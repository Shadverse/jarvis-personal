import { createHash, randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { privateStateDirectory } from "./auth.mjs";
import { callLocalOpenClaw, privateInventoryConfig } from "./local-inventory.mjs";

export const mcpConnector = "mcp";
const scope = "catalog:probe";
const name = "reviewed-catalog";
const lifetime = 15 * 60_000;

export async function loadMcpProbe(env = process.env, creatorPort = 18789) {
  const bin = env.JARVIS_MCP_OPENCLAW;
  if (bin === undefined) return null;
  if (!isAbsolute(bin)) throw Error("Expected an absolute MCP CLI path.");
  const root = privateStateDirectory(env.JARVIS_MCP_STATE);
  if (root === await realpath(env.JARVIS_STATE)) throw Error("Separate the MCP state.");
  const path = join(root, "openclaw.json");
  async function endpoint() {
    if (await realpath(path) !== path) throw Error("Expected a dedicated MCP config.");
    const config = await privateInventoryConfig(path);
    const servers = config?.mcp?.servers;
    const server = servers?.[name];
    if (
      Object.keys(config).length !== 1 ||
      Object.keys(config.mcp ?? {}).length !== 1 ||
      !server ||
      Object.keys(servers).length !== 1 ||
      Object.keys(server).length !== 2 ||
      server.transport !== "streamable-http" ||
      typeof server.url !== "string"
    ) throw Error("Expected one fixed Streamable HTTP server in the dedicated MCP config.");
    const url = new URL(server.url);
    const port = Number(url.port);
    if (
      url.origin !== `http://127.0.0.1:${port}` ||
      url.href !== url.origin + "/mcp" ||
      port < 1024 ||
      [creatorPort, Number(env.PORT || 3000), Number(env.JARVIS_DEVICES_PORT), Number(env.JARVIS_SKILLS_PORT)].includes(port)
    ) throw Error("Expected a separate loopback MCP server.");
    return url.href;
  }
  const admitted = await endpoint();
  let busy = false;
  async function check(signal) {
    if (busy) throw Error("MCP probe busy.");
    busy = true;
    try {
      if (await endpoint() !== admitted) throw Error("MCP endpoint changed.");
      signal.throwIfAborted();
      const result = await callLocalOpenClaw(bin, root, ["mcp", "probe", name, "--json"], signal);
      if (result.cleanupError || !Array.isArray(result.diagnostics) || result.diagnostics.length ||
          !Object.hasOwn(result.servers ?? {}, name) || Object.keys(result.servers).length !== 1)
        throw Error("MCP health could not be confirmed.");
    } finally {
      busy = false;
    }
  }
  return { identity: createHash("sha256").update(JSON.stringify([root, bin, admitted])).digest("hex"), check };
}

export function openMcpConnector(db, probe) {
  if (!probe) return null;
  db.exec(`
    CREATE TABLE IF NOT EXISTS mcp_probe_grants (
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      revision TEXT NOT NULL, endpoint TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER,
      last_checked INTEGER, health TEXT
    );
  `);
  const read = db.prepare("SELECT * FROM mcp_probe_grants WHERE owner=? AND endpoint=?");
  const grant = db.prepare(`
    INSERT INTO mcp_probe_grants (owner,revision,endpoint,expires) VALUES(?,?,?,?)
    ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,endpoint=excluded.endpoint,expires=excluded.expires,
    revoked=NULL,last_checked=NULL,health=NULL
  `);
  const revoke = db.prepare("UPDATE mcp_probe_grants SET revoked=? WHERE owner=? AND endpoint=? AND revoked IS NULL");
  const checked = db.prepare(`
    UPDATE mcp_probe_grants SET last_checked=?,health=? WHERE owner=? AND revision=?
    AND revoked IS NULL AND expires>?
  `);
  const active = new Map();
  return {
    inspect(owner) {
      const current = read.get(owner, probe.identity);
      const status = !current ? "not_granted" : current.revoked ? "revoked"
        : current.expires <= Date.now() ? "expired" : "granted";
      return {
        id: mcpConnector, scopes: [scope], status,
        expires: status === "granted" ? current.expires : null,
        health: status === "granted" ? current.health ?? "unchecked" : "unchecked",
      };
    },
    async change(owner, body, signal) {
      if (body.scope !== scope || Object.keys(body).length !== 3) return "integration_invalid";
      if (body.operation === "grant") {
        grant.run(owner, randomUUID(), probe.identity, Date.now() + lifetime);
        active.get(owner)?.abort();
        return null;
      }
      if (body.operation === "revoke") {
        revoke.run(Date.now(), owner, probe.identity);
        active.get(owner)?.abort();
        return null;
      }
      if (body.operation !== "probe") return "integration_invalid";
      const current = read.get(owner, probe.identity);
      if (!current || current.revoked || current.expires <= Date.now()) return "integration_scope";
      if (active.has(owner)) return "integration_busy";
      const controller = new AbortController();
      const remaining = Math.max(1, current.expires - Date.now());
      const admitted = AbortSignal.any([signal, controller.signal, AbortSignal.timeout(remaining)]);
      active.set(owner, controller);
      try {
        let health = "reachable";
        try {
          await probe.check(admitted);
        } catch {
          health = "unavailable";
        }
        const now = Date.now();
        if (admitted.aborted || !checked.run(now, health, owner, current.revision, now).changes)
          return "integration_scope";
        return null;
      } finally {
        active.delete(owner);
      }
    },
  };
}
