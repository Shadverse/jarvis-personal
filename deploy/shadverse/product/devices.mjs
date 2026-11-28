import { randomUUID } from "node:crypto";
import { validName } from "./auth.mjs";
import { loadLocalInventory } from "./local-inventory.mjs";

const nodeKey = /^[A-Za-z0-9_-]{1,128}$/u;
const day = 86_400_000;
const field = (value) =>
  typeof value === "string" && /^[A-Za-z0-9 ._+-]{1,48}$/u.test(value) ? value : null;

export async function loadDeviceInventory(env = process.env, creatorPort = 18789) {
  const call = await loadLocalInventory(env, "DEVICES", [creatorPort]);
  if (!call) return null;
  return (method, nodeId, signal) => {
    if (method === "node.list") return call("node.list", undefined, signal);
    if (method === "node.describe" && nodeKey.test(nodeId))
      return call("node.describe", { nodeId }, signal);
    throw Error("Unapproved device RPC.");
  };
}

function projected(node, nodeId) {
  if (node?.nodeId !== nodeId || node.paired !== true || typeof node.connected !== "boolean")
    return null;
  return {
    connected: node.connected,
    platform: field(node.platform),
    version: field(node.version),
  };
}

export function openDeviceGrants(db, read, actionsEnabled = false) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS device_inventory_grants (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL, label TEXT NOT NULL, expires INTEGER NOT NULL,
      accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted IN (0,1)),
      PRIMARY KEY(owner,node_id), UNIQUE(node_id)
    );
  `);
  if (!db.prepare("PRAGMA table_info(device_inventory_grants)").all().some(({ name }) => name === "action_revision"))
    db.exec("ALTER TABLE device_inventory_grants ADD COLUMN action_revision TEXT");
  const actionGrant = db.prepare(`
    SELECT label,expires,action_revision AS revision FROM device_inventory_grants
    WHERE owner=? AND node_id=? AND expires>? AND accepted=1 AND action_revision IS NOT NULL
  `);
  const user = db.prepare("SELECT id FROM users WHERE name=?");
  const inspect = db.prepare(`
    SELECT node_id AS id,label,expires,accepted,action_revision IS NOT NULL AS notify FROM device_inventory_grants
    WHERE owner=? AND expires>? ORDER BY node_id
  `);
  const detail = db.prepare(`
    SELECT label,expires,accepted,action_revision AS revision FROM device_inventory_grants
    WHERE owner=? AND node_id=? AND expires>?
  `);
  const grant = db.prepare(`
    INSERT INTO device_inventory_grants(owner,node_id,label,expires,action_revision)
    SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM device_inventory_grants WHERE owner=?) < 32
      OR EXISTS(SELECT 1 FROM device_inventory_grants WHERE owner=? AND node_id=?)
    ON CONFLICT(node_id) DO UPDATE SET label=excluded.label,expires=excluded.expires,accepted=0,action_revision=excluded.action_revision
      WHERE device_inventory_grants.owner=excluded.owner
  `);
  const remove = db.prepare("DELETE FROM device_inventory_grants WHERE owner=? AND node_id=?");
  const purge = db.prepare(
    "DELETE FROM device_inventory_grants WHERE (owner=? OR node_id=?) AND expires<=?",
  );
  const accept = db.prepare(`
    UPDATE device_inventory_grants SET accepted=1 WHERE owner=? AND node_id=? AND expires>?
  `);

  const list = (owner, now) => inspect.all(owner, now).map(({ notify, ...row }) =>
    actionsEnabled && notify ? { ...row, notificationOffered: true } : row);

  return {
    actionGrant(owner, id) {
      return actionsEnabled && nodeKey.test(id) ? actionGrant.get(owner, id, Date.now()) : null;
    },
    async inventory(owner, id, current = () => true, signal) {
      const authorized = id === null ? null : detail.get(owner, id, Date.now());
      if (id !== null && (!nodeKey.test(id) || !authorized?.accepted))
        return { status: 404, error: "device_missing" };
      const grants = list(owner, Date.now());
      if (!read || !grants.some((row) => row.accepted)) {
        return id === null
          ? { status: 200, available: Boolean(read), grants, nodes: [] }
          : { status: 503, error: "device_unavailable" };
      }
      try {
        const remote = id === null ? await read("node.list", undefined, signal) : await read("node.describe", id, signal);
        if (!current()) return { status: 401, error: "auth" };
        if (id !== null) {
          const live = detail.get(owner, id, Date.now());
          const node = projected(remote, id);
          return live?.accepted && live.expires === authorized.expires && node
            ? { status: 200, node: { id, label: live.label, ...node } }
            : { status: 404, error: "device_missing" };
        }
        if (!Array.isArray(remote?.nodes)) throw Error("Invalid inventory response.");
        const visible = list(owner, Date.now());
        const admitted = new Map(
          grants.filter((row) => row.accepted).map((row) => [row.id, row.expires]),
        );
        const byId = new Map(
          remote.nodes
            .filter((node) => node && typeof node.nodeId === "string")
            .map((node) => [node.nodeId, node]),
        );
        return {
          status: 200,
          available: true,
          grants: visible,
          nodes: visible.flatMap((row) => {
            const node =
              row.accepted && admitted.get(row.id) === row.expires
                ? projected(byId.get(row.id), row.id)
                : null;
            return node ? [{ id: row.id, label: row.label, ...node }] : [];
          }),
        };
      } catch {
        if (!current()) return { status: 401, error: "auth" };
        return id === null
          ? { status: 200, available: false, grants: list(owner, Date.now()), nodes: [] }
          : { status: 503, error: "device_unavailable" };
      }
    },
    change(session, body, canAdminister) {
      const id = body?.id;
      if (typeof id !== "string" || !nodeKey.test(id))
        return { status: 400, error: "device_invalid" };
      const operation = body.operation;
      const administrative = operation === "grant" || operation === "revoke";
      if (administrative && !canAdminister) return { status: 403, error: "forbidden" };
      const account = administrative && validName(body.account) ? user.get(body.account) : null;
      if (administrative && !account) return { status: 404, error: "device_missing" };
      const now = Date.now();
      if (operation === "grant") {
        if (body.notify !== undefined && (!actionsEnabled || typeof body.notify !== "boolean"))
          return { status: 400, error: "device_invalid" };
        const label = typeof body.label === "string" ? body.label.trim() : "";
        if (
          !label ||
          label.length > 100 ||
          /[\x00-\x1f\x7f]/u.test(label) ||
          !Number.isInteger(body.days) ||
          body.days < 1 ||
          body.days > 30
        )
          return { status: 400, error: "device_invalid" };
        purge.run(account.id, id, now);
        // Re-issuing an existing grant always requires fresh account consent.
        if (
          !grant.run(account.id, id, label, now + body.days * day, body.notify ? randomUUID() : null, account.id, account.id, id)
            .changes
        )
          return { status: 409, error: "device_limit" };
      } else if (operation === "revoke" || operation === "decline") {
        if (!remove.run(account?.id ?? session.userId, id).changes)
          return { status: 404, error: "device_missing" };
      } else if (operation === "accept") {
        const offered = detail.get(session.userId, id, now);
        if (offered?.revision && (!actionsEnabled || body.notify !== true))
          return { status: 400, error: "device_invalid" };
        if (!accept.run(session.userId, id, now).changes)
          return { status: 404, error: "device_missing" };
      } else return { status: 400, error: "device_invalid" };
      return { status: 200, grants: list(session.userId, now) };
    },
  };
}
