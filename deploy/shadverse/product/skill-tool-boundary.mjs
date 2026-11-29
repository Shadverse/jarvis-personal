import { randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

// This is the only implemented adapter. Its input contains no source text,
// prompt, tool arguments, credentials, executable name or network destination.
export function mockSkillExecutor(wait = async () => {}) {
  return async ({ evidenceCount }, signal) => {
    await wait(signal);
    signal.throwIfAborted();
    return { evidenceCount };
  };
}

const tools = Object.freeze({
  evidence_count: Object.freeze({ permission: "workspace.read_owned", spendMicros: 0 }),
});
const denied = { status: 403, error: "skill_tool_denied" };
const unavailable = { status: 404, error: "skill_missing" };
const invalid = { status: 400, error: "skill_invalid" };
const canceled = { status: 409, error: "skill_tool_canceled" };
const exact = (value, keys) => Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
export const skillToolOperation = (operation) =>
  ["tool-prepare", "tool-confirm", "tool-cancel", "tool-audit"].includes(operation);

export function openSkillToolBoundary(db, { tenant, verify, clock = Date.now, mock } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS private_skill_tool_audit (
      seq INTEGER PRIMARY KEY, tenant TEXT NOT NULL, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ticket TEXT, skill TEXT, version INTEGER, tool TEXT, state TEXT NOT NULL, reason TEXT,
      recorded INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS private_skill_tool_audit_owner ON private_skill_tool_audit(tenant,owner,seq DESC);
  `);
  const insert = db.prepare(`INSERT INTO private_skill_tool_audit
    (tenant,owner,ticket,skill,version,tool,state,reason,recorded) VALUES(?,?,?,?,?,?,?,?,?)`);
  const audit = db.prepare(`SELECT ticket,skill,version,tool,state,reason,recorded FROM private_skill_tool_audit
    WHERE tenant=? AND owner=? ORDER BY seq DESC LIMIT 50`);
  const tickets = new Map();
  const record = (owner, ticket, state, reason = null) => insert.run(
    tenant, owner, ticket?.id ?? null, ticket?.skill ?? null, ticket?.version ?? null,
    ticket?.tool ?? null, state, reason, clock(),
  );

  function admits(actor, ticket, policy) {
    if (!actor.current() || actor.paused?.aborted || ticket.preparedPause?.aborted) return null;
    return verify(actor.owner, ticket.skill, ticket.version, ticket.project, policy.permission);
  }

  return async function handle(actor, body) {
    if (!actor || actor.tenant !== tenant || !Number.isSafeInteger(actor.owner) ||
        typeof actor.session !== "string" || !actor.session || typeof actor.current !== "function" ||
        !actor.current()) return denied;
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid;
    const { operation } = body;
    if (operation === "tool-audit")
      return exact(body, ["operation"]) ? { status: 200, audit: audit.all(tenant, actor.owner) } : invalid;

    if (operation === "tool-prepare") {
      if (!exact(body, ["operation", "id", "expected", "projectId", "tool", "spendMicros"]) ||
          !validConversationId(body.id) || !Number.isSafeInteger(body.expected) ||
          !(body.projectId === null || validConversationId(body.projectId))) return invalid;
      if (typeof body.tool !== "string" || !Object.hasOwn(tools, body.tool) || body.spendMicros !== 0 || !mock) {
        record(actor.owner, null, "denied", "policy");
        return denied;
      }
      const policy = tools[body.tool];
      const ticket = { id: randomUUID(), owner: actor.owner, session: actor.session, skill: body.id,
        version: body.expected, project: body.projectId, tool: body.tool, preparedPause: actor.paused, expires: clock() + 60_000, phase: "prepared" };
      if (policy.spendMicros !== 0 || !admits(actor, ticket, policy)) {
        record(actor.owner, null, "denied", "preflight");
        return denied;
      }
      for (const [id, pending] of tickets) {
        if (pending.phase === "prepared" && pending.expires <= clock()) {
          tickets.delete(id);
          record(pending.owner, pending, "canceled", "expired");
        }
      }
      if (tickets.size >= 100 || [...tickets.values()].some((pending) =>
        pending.owner === actor.owner && pending.session === actor.session))
        return { status: 409, error: "skill_version_conflict" };
      tickets.set(ticket.id, ticket);
      record(actor.owner, ticket, "prepared");
      return { status: 200, ticket: { id: ticket.id, skill: ticket.skill, version: ticket.version,
        projectId: ticket.project, tool: ticket.tool, spendMicros: policy.spendMicros, expires: ticket.expires, simulated: true } };
    }

    if (!exact(body, ["operation", "ticket"]) || !validConversationId(body.ticket)) return invalid;
    const ticket = tickets.get(body.ticket);
    if (!ticket || ticket.owner !== actor.owner || ticket.session !== actor.session) return unavailable;
    if (operation === "tool-cancel") {
      if (ticket.controller) ticket.controller.abort();
      else {
        tickets.delete(ticket.id);
        record(actor.owner, ticket, "canceled", "owner");
      }
      return { status: 200, canceled: true };
    }
    if (operation !== "tool-confirm" || ticket.phase !== "prepared") return unavailable;
    const policy = tools[ticket.tool];
    const granted = ticket.expires > clock() && admits(actor, ticket, policy);
    if (!granted) {
      tickets.delete(ticket.id);
      record(actor.owner, ticket, "denied", "revalidation");
      return denied;
    }
    ticket.phase = "started";
    const controller = ticket.controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, ticket.expires - clock())),
      ...(actor.paused ? [actor.paused] : []), ...(actor.disconnected ? [actor.disconnected] : [])]);
    record(actor.owner, ticket, "started");
    try {
      const result = await new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        if (signal.aborted) return abort();
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve().then(() => {
          signal.throwIfAborted();
          return mock({ evidenceCount: granted.evidenceCount }, signal);
        })
          .then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      });
      signal.throwIfAborted();
      if (!admits(actor, ticket, policy)) {
        record(actor.owner, ticket, "denied", "revalidation");
        return denied;
      }
      if (result?.evidenceCount !== granted.evidenceCount) throw Error("Invalid mock result");
      record(actor.owner, ticket, "completed");
      return { status: 200, result: { simulated: true, evidenceCount: granted.evidenceCount, spendMicros: 0 } };
    } catch {
      record(actor.owner, ticket, signal.aborted ? "canceled" : "failed", signal.aborted ? "interrupted" : "adapter");
      return signal.aborted ? canceled : { status: 503, error: "skill_tool_denied" };
    } finally { tickets.delete(ticket.id); }
  };
}
