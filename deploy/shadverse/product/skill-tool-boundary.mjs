import { createHash, randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

const fixtureAdapters = new WeakSet();

// The fixture receives a count and an abort signal. It has no tool or provider transport.
export function mockSkillExecutor(wait = async () => {}) {
  const adapter = async ({ evidenceCount }, signal) => {
    await wait(signal);
    signal.throwIfAborted();
    return { evidenceCount };
  };
  fixtureAdapters.add(adapter);
  return adapter;
}

const tools = Object.freeze({
  evidence_count: Object.freeze({ permission: "workspace.read_owned", spendMicros: 0 }),
});
const ticketLifetime = 60_000;
const fixtureBudget = 5_000;
const denied = { status: 403, error: "skill_tool_denied" };
const unavailable = { status: 404, error: "skill_missing" };
const invalid = { status: 400, error: "skill_invalid" };
const canceled = { status: 409, error: "skill_tool_canceled" };
const failed = { status: 503, error: "skill_tool_denied" };
const busy = { status: 409, error: "skill_version_conflict" };
const exact = (value, keys) => Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const correlate = (ticket) => createHash("sha256").update(ticket).digest("hex");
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
  function record(owner, ticket, state, reason = null) {
    try {
      insert.run(tenant, owner, ticket?.correlation ?? null, ticket?.skill ?? null,
        ticket?.version ?? null, ticket?.tool ?? null, state, reason, clock());
      return true;
    } catch {
      return false;
    }
  }

  function admission(actor, ticket, policy) {
    if (!actor.current() || actor.paused?.aborted || actor.disconnected?.aborted ||
        ticket.preparedPause?.aborted || clock() >= ticket.expires ||
        performance.now() >= ticket.monotonicExpiry) return null;
    const grant = verify(actor.owner, ticket.skill, ticket.version, ticket.project, policy.permission);
    return grant && (!ticket.approvalId || ticket.approvalId === grant.approvalId) ? grant : null;
  }

  return async function handle(actor, body) {
    if (!actor || actor.tenant !== tenant || !Number.isSafeInteger(actor.owner) ||
        typeof actor.session !== "string" || !actor.session || typeof actor.current !== "function" ||
        !actor.current()) return denied;
    const finish = (ticket, state, reason, response) =>
      record(actor.owner, ticket, state, reason) ? response : failed;
    const reject = (reason, response = denied) => finish(null, "denied", reason, response);

    if (!body || typeof body !== "object" || Array.isArray(body)) return reject("malformed", invalid);
    const { operation } = body;
    if (operation === "tool-audit") {
      if (!exact(body, ["operation"])) return reject("malformed", invalid);
      try {
        const events = audit.all(tenant, actor.owner).map(({ ticket, ...event }) => ({
          ...event, correlation: ticket && (/^[a-f0-9]{64}$/.test(ticket) ? ticket : correlate(ticket)),
        }));
        return { status: 200, audit: events };
      } catch {
        return failed;
      }
    }

    if (operation === "tool-prepare") {
      if (!exact(body, ["operation", "id", "expected", "projectId", "tool", "spendMicros"]) ||
          !validConversationId(body.id) || !Number.isSafeInteger(body.expected) || body.expected < 1 ||
          !(body.projectId === null || validConversationId(body.projectId))) return reject("malformed", invalid);
      if (typeof body.tool !== "string" || !Object.hasOwn(tools, body.tool) ||
          body.spendMicros !== 0 || !fixtureAdapters.has(mock)) return reject("policy");
      const policy = tools[body.tool];
      const id = randomUUID();
      const ticket = { id, correlation: correlate(id), owner: actor.owner, session: actor.session,
        skill: body.id, version: body.expected, project: body.projectId, tool: body.tool,
        preparedPause: actor.paused, expires: clock() + ticketLifetime,
        monotonicExpiry: performance.now() + ticketLifetime, phase: "prepared" };
      const grant = admission(actor, ticket, policy);
      if (policy.spendMicros !== 0 || !grant) return reject("preflight");
      ticket.approvalId = grant.approvalId;
      ticket.expires = Math.min(ticket.expires, grant.validUntil);

      for (const [pendingId, pending] of tickets) {
        if (pending.phase === "prepared" && (pending.expires <= clock() ||
            pending.monotonicExpiry <= performance.now())) {
          tickets.delete(pendingId);
          if (!record(pending.owner, pending, "canceled", "expired")) return failed;
        }
      }
      if (tickets.size >= 100 || [...tickets.values()].some((pending) =>
        pending.owner === actor.owner)) return reject("capacity", busy);
      if (!record(actor.owner, ticket, "prepared")) return failed;
      tickets.set(ticket.id, ticket);
      return { status: 200, ticket: { id: ticket.id, skill: ticket.skill, version: ticket.version,
        projectId: ticket.project, tool: ticket.tool, spendMicros: policy.spendMicros, expires: ticket.expires, simulated: true } };
    }

    if (!["tool-confirm", "tool-cancel"].includes(operation) ||
        !exact(body, ["operation", "ticket"]) || !validConversationId(body.ticket)) return reject("malformed", invalid);
    const ticket = tickets.get(body.ticket);
    if (!ticket || ticket.owner !== actor.owner || ticket.session !== actor.session ||
        ticket.phase === "draining") return reject("ticket_unavailable", unavailable);
    if (operation === "tool-cancel") {
      if (ticket.controller) {
        ticket.controller.abort();
        return finish(ticket, "cancel_requested", "owner", { status: 200, canceled: true });
      }
      tickets.delete(ticket.id);
      return finish(ticket, "canceled", "owner", { status: 200, canceled: true });
    }
    if (ticket.phase !== "prepared") return reject("ticket_unavailable", unavailable);
    const policy = tools[ticket.tool];
    if (!admission(actor, ticket, policy)) {
      tickets.delete(ticket.id);
      return finish(ticket, "denied", "revalidation", denied);
    }
    if (!record(actor.owner, ticket, "started")) {
      tickets.delete(ticket.id);
      return failed;
    }

    ticket.phase = "started";
    const controller = ticket.controller = new AbortController();
    const wallDeadline = Math.min(ticket.expires, clock() + fixtureBudget);
    const monotonicDeadline = Math.min(ticket.monotonicExpiry, performance.now() + fixtureBudget);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, wallDeadline - clock())),
      ...(actor.paused ? [actor.paused] : []), ...(actor.disconnected ? [actor.disconnected] : []),
      ...(ticket.preparedPause ? [ticket.preparedPause] : [])]);
    const checkDeadline = () => {
      if (clock() >= wallDeadline || performance.now() >= monotonicDeadline) controller.abort();
      signal.throwIfAborted();
    };
    let settled = false;
    const markSettled = () => {
      settled = true;
      if (ticket.phase === "draining") tickets.delete(ticket.id);
    };
    const work = Promise.resolve().then(async () => {
      checkDeadline();
      const grant = admission(actor, ticket, policy);
      if (!grant) return null;
      const result = await mock({ evidenceCount: grant.evidenceCount }, signal);
      if (result?.evidenceCount !== grant.evidenceCount) throw Error("Invalid fixture result");
      return result;
    });
    work.then(markSettled, markSettled);

    let onAbort;
    try {
      const result = await Promise.race([work, new Promise((_, rejectAbort) => {
        onAbort = () => rejectAbort(signal.reason);
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
      })]);
      checkDeadline();
      if (!result || !admission(actor, ticket, policy))
        return finish(ticket, "denied", "revalidation", denied);
      return finish(ticket, "completed", null, {
        status: 200, result: { simulated: true, evidenceCount: result.evidenceCount, spendMicros: 0 },
      });
    } catch {
      return signal.aborted
        ? finish(ticket, "canceled", "interrupted", canceled)
        : finish(ticket, "failed", "adapter", failed);
    } finally {
      signal.removeEventListener("abort", onAbort);
      if (settled) tickets.delete(ticket.id);
      else ticket.phase = "draining";
    }
  };
}
