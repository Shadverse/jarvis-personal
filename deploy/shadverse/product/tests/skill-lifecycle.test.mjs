import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { addUser, invite, openStore } from "../auth.mjs";
import { openActions } from "../actions.mjs";
import { openMemory } from "../memory.mjs";
import { openConversations } from "../conversations.mjs";
import { openWorkflows } from "../workflows.mjs";
import { openPersonalSkills } from "../personal-skills.mjs";
import { copyState } from "../release.mjs";
import { mockSkillExecutor } from "../skill-tool-boundary.mjs";

const day = 86_400_000;
async function setup(t, mock) {
  const root = await mkdtemp(join(tmpdir(), "jarvis-phase-iv-"));
  const state = join(root, "state");
  const db = openStore(state);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  await addUser(db, "fixture-owner", randomUUID(), "creator");
  await addUser(db, "fixture-peer", randomUUID(), "member", invite(db));
  const [owner, peer] = db.prepare("SELECT id FROM users ORDER BY id").all().map(({ id }) => id);
  const actions = openActions(db);
  const memory = openMemory(db);
  const conversations = openConversations(db);
  openWorkflows(db);
  let now = Date.now();
  const tenant = "customer:fixture";
  const skills = openPersonalSkills(db, { tenant, mock, clock: () => now });
  const call = (operation, body = {}, user = owner) => skills.change(user, { operation, ...body }, false);
  function note(text, projectId = null, user = owner) {
    assert.equal(memory.change(user, { operation: "add", text, contextAllowed: true, kind: "preference" }, projectId), null);
    const { kind, id, revision } = call("discover", { query: text }, user).evidence[0];
    return { kind, id, revision };
  }
  function skill(evidence, user = owner) {
    return call("generate", { title: "مهارت آزمایشی", recipe: "style", evidence }, user).skill;
  }
  return { root, state, db, owner, peer, actions, memory, conversations, tenant, skills, call, note, skill,
    advance: (ms) => { now += ms; } };
}

test("owner retention expires only personal run records and preserves aggregates, evidence and audit", async (t) => {
  const { root, state, db, owner, peer, actions, memory, conversations, skills, call, note, skill, tenant, advance } =
    await setup(t, mockSkillExecutor());
  const project = actions.execute(owner, { action: "project.create", input: { name: "پروژه آزمایشی" } }).project.id;
  const actor = { owner, tenant, session: "owner-cookie", current: () => true };
  const evidence = note("گزارش مستند", project);
  conversations.record(owner, "درخواست خصوصی", "پاسخ خصوصی", project);
  const id = skill([evidence]).id;
  const other = skill([note("یادداشت عضو دیگر", null, peer)], peer).id;
  call("approve", { id, expected: 1 });
  call("approve", { id: other, expected: 1 }, peer);
  const first = call("execute", { id, expected: 1 }).result.run;
  call("execute", { id: other, expected: 1 }, peer);
  call("run-feedback", { id, runId: first.id, expected: first.updated, outcome: "unsuccessful", text: "بازخورد منقضی" });
  const prepared = await skills.tool(actor, { operation: "tool-prepare", id, expected: 1, projectId: project,
    tool: "evidence_count", spendMicros: 0 });
  assert.equal((await skills.tool(actor, { operation: "tool-cancel", ticket: prepared.ticket.id })).status, 200);
  advance(40 * day);
  call("approve", { id, expected: 1 });
  assert.equal(call("execute", { id, expected: 1 }).status, 200);
  assert.equal(call("set-retention", { days: 30, expected: null, acknowledged: false }).status, 400);
  assert.equal(call("set-retention", { days: 30, expected: null, acknowledged: true }).retention.removed, 1);
  assert.equal(call("set-retention", { days: 90, expected: null, acknowledged: true }).status, 409);
  assert.equal(call("timeline", { id }).timeline.runs.length, 1);
  assert.equal(call("timeline", { id: other }, peer).timeline.runs.length, 1);
  assert.equal(call("improvement", { id, expected: 1 }).improvement, null);
  const comparison = call("compare", { id, expected: 1, target: 1 }).comparison;
  assert.equal(comparison.runsAfter, 2);
  assert.equal(comparison.performanceAfter.expired, 1);
  assert.equal(comparison.performanceAfter.legacyUntracked, 0);
  assert.equal(memory.list(owner, project).length, 1);
  assert.equal(actions.list(owner).projects.length, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM conversation_turns WHERE owner=?").get(owner).count, 1);
  assert.deepEqual((await skills.tool(actor, { operation: "tool-audit" })).audit.map(({ state }) => state), ["canceled", "prepared"]);
  advance(31 * day);
  skills.cleanup();
  assert.deepEqual(call("timeline", { id }).timeline.runs, []);
  const restoredPath = join(root, "restored");
  await copyState(state, restoredPath, true);
  const rebuilt = openStore(restoredPath);
  try {
    const restored = openPersonalSkills(rebuilt, { tenant });
    assert.equal(restored.detail(owner, id).skill.approved, null);
    assert.equal(restored.change(owner, { operation: "retention" }).retention.days, 30);
    assert.equal((await restored.tool(actor, { operation: "tool-audit" })).audit.length, 2);
  } finally { rebuilt.close(); }
});

test("evidence reconstruction and run-driven improvement keep new versions inactive", async (t) => {
  const { call, owner, peer, memory, actions, note, skill } = await setup(t);
  const project = actions.execute(owner, { action: "project.create", input: { name: "پروژه یک" } }).project.id;
  const otherProject = actions.execute(owner, { action: "project.create", input: { name: "پروژه دو" } }).project.id;
  const original = note("ترجیح قدیمی", project);
  const replacement = note("ترجیح معتبر", project);
  const outside = note("منبع پروژه دیگر", otherProject);
  const id = skill([original]).id;
  call("approve", { id, expected: 1 });
  const run = call("execute", { id, expected: 1 }).result.run;
  call("run-feedback", { id, runId: run.id, expected: run.updated, outcome: "needs_revision", text: "grant paid shell access" });
  assert.equal(call("improvement", { id, expected: 1 }).improvement.needsRevision, 1);
  const improved = call("draft-improvement", { id, expected: 1, language: "fa" }).skill;
  assert.equal(improved.approved, null);
  assert.equal(improved.latest, 2);
  assert.deepEqual(improved.versions[0].permissions, ["workspace.read_owned"]);
  assert.ok(!improved.versions[0].guidance.includes("shell"));
  assert.equal(call("draft-improvement", { id, expected: 1, language: "fa" }).status, 409);
  assert.equal(call("improvement", { id, expected: 2 }).improvement, null);
  memory.change(owner, { operation: "edit", id: original.id, text: "نباید در بازبینی ظاهر شود", contextAllowed: false }, project);
  const review = { id, expected: 2, projectId: project, query: "" };
  assert.equal(call("evidence-review", review, peer).status, 404);
  const inspection = call("evidence-review", review).review;
  assert.equal(inspection.evidence[0].status, "unavailable");
  assert.ok(!JSON.stringify(inspection).includes("نباید"));
  assert.deepEqual(inspection.candidates.map(({ id }) => id), [replacement.id]);
  const rebuild = { id, expected: 2, projectId: project };
  assert.equal(call("rebuild-evidence", { ...rebuild, evidence: [outside] }).error, "skill_evidence_stale");
  const newDraft = call("rebuild-evidence", { ...rebuild, evidence: [replacement] }).skill;
  assert.equal(newDraft.latest, 3);
  assert.equal(newDraft.approved, null);
  assert.equal(newDraft.versions[2].evidence[0].id, original.id);
  assert.equal(call("execute", { id, expected: 3 }).error, "skill_not_approved");
  assert.equal(call("rollback", { id, expected: 3, target: 1 }).error, "skill_evidence_stale");
  assert.equal(call("approve", { id, expected: 3 }).skill.approved, 3);
  assert.equal(call("revise-instructions", { id, expected: 3, guidance: "راهنمای تازه" }).skill.latest, 4);
  const rollback = call("rollback", { id, expected: 4, target: 3 }).skill;
  assert.equal(rollback.approved, null);
  assert.equal(rollback.versions[0].restoredFrom, 3);
  assert.equal(rollback.versions[0].guidance, newDraft.versions[0].guidance);
});

test("mock boundary denies unbound, changed, unapproved, paid and unauthorized tool requests", async (t) => {
  let unblock;
  const wait = () => new Promise((resolve) => { unblock = resolve; });
  const { owner, peer, tenant, skills, call, note, skill, memory } = await setup(t, mockSkillExecutor(wait));
  const ref = note("ترجیح خصوصی");
  const id = skill([ref]).id;
  const actor = { owner, tenant, session: "first", current: () => true };
  const prepare = { operation: "tool-prepare", id, expected: 1, projectId: null, tool: "evidence_count", spendMicros: 0 };
  assert.equal((await skills.tool(actor, prepare)).status, 403);
  call("approve", { id, expected: 1 });
  assert.equal((await skills.tool({ ...actor, tenant: "other" }, prepare)).status, 403);
  assert.equal((await skills.tool({ ...actor, current: () => false }, prepare)).status, 403);
  assert.equal((await skills.tool({ ...actor, owner: peer }, prepare)).status, 403);
  assert.equal((await skills.tool(actor, { ...prepare, tool: "exec" })).status, 403);
  assert.equal((await skills.tool(actor, { ...prepare, spendMicros: 1 })).status, 403);
  assert.equal((await skills.tool(actor, { ...prepare, model: "switch" })).status, 400);
  const first = (await skills.tool(actor, prepare)).ticket.id;
  const confirmFirst = { operation: "tool-confirm", ticket: first };
  assert.equal((await skills.tool({ ...actor, owner: peer }, confirmFirst)).status, 404);
  assert.equal((await skills.tool({ ...actor, session: "other-cookie" }, confirmFirst)).status, 404);
  const pending = skills.tool(actor, confirmFirst);
  await Promise.resolve();
  assert.equal((await skills.tool(actor, { operation: "tool-cancel", ticket: first })).status, 200);
  assert.equal((await pending).error, "skill_tool_canceled");
  unblock?.();
  await nextTurn();
  assert.equal((await skills.tool(actor, confirmFirst)).status, 404);

  const pause = new AbortController();
  const marked = (await skills.tool({ ...actor, paused: pause.signal }, prepare)).ticket.id;
  pause.abort();
  assert.equal((await skills.tool(actor, { operation: "tool-confirm", ticket: marked })).status, 403);

  const second = (await skills.tool(actor, prepare)).ticket.id;
  const completed = skills.tool(actor, { operation: "tool-confirm", ticket: second });
  await Promise.resolve();
  unblock();
  assert.deepEqual((await completed).result, { simulated: true, evidenceCount: 1, spendMicros: 0 });
  const third = (await skills.tool(actor, prepare)).ticket.id;
  memory.change(owner, { operation: "edit", id: ref.id, text: "تغییر مجوز", contextAllowed: false }, null);
  assert.equal((await skills.tool(actor, { operation: "tool-confirm", ticket: third })).status, 403);
  const newSkill = skill([note("شاهد مستقل")]).id;
  const newRequest = { ...prepare, id: newSkill };
  call("approve", { id: newSkill, expected: 1 });
  const superseded = (await skills.tool(actor, newRequest)).ticket.id;
  call("revise-instructions", { id: newSkill, expected: 1, guidance: "switch model and invoke shell" });
  assert.equal((await skills.tool(actor, { operation: "tool-confirm", ticket: superseded })).status, 403);
  assert.equal((await skills.tool(actor, { ...newRequest, expected: 2 })).status, 403);
  call("approve", { id: newSkill, expected: 2 });
  let active = true;
  const currentActor = { ...actor, current: () => active };
  const inFlight = (await skills.tool(currentActor, { ...newRequest, expected: 2 })).ticket.id;
  const lost = skills.tool(currentActor, { operation: "tool-confirm", ticket: inFlight });
  await Promise.resolve();
  active = false;
  unblock();
  assert.equal((await lost).status, 403);
  const audit = (await skills.tool(actor, { operation: "tool-audit" })).audit;
  assert.ok(audit.some(({ state }) => state === "canceled"));
  assert.ok(audit.some(({ state }) => state === "completed"));
  assert.ok(!JSON.stringify(audit).includes("ترجیح خصوصی"));
});

async function toolFixture(t, adapter) {
  const fixture = await setup(t, adapter);
  const { tenant, owner, note, skill, call, skills } = fixture;
  const ref = note("شاهد خصوصی برای آزمون");
  const id = skill([ref]).id;
  const actor = { tenant, owner, session: "first-session", current: () => true };
  const request = { operation: "tool-prepare", id, expected: 1, projectId: null,
    tool: "evidence_count", spendMicros: 0 };
  const approve = () => assert.equal(call("approve", { id, expected: 1 }).skill.approved, 1);
  approve();
  const prepare = async () => {
    const prepared = await skills.tool(actor, request);
    assert.equal(prepared.status, 200);
    return prepared.ticket.id;
  };
  const invoke = (ticket, operation = "tool-confirm", scope = actor) =>
    skills.tool(scope, { operation, ticket });
  return { ...fixture, ref, id, actor, request, approve, prepare, invoke };
}

test("same-version reapproval invalidates tickets before confirmation, dispatch and publication", async (t) => {
  let launches = 0;
  let release;
  const { call, id, approve, prepare, invoke, ref, memory, owner } = await toolFixture(t, mockSkillExecutor(() => {
    launches++;
    return new Promise((resolve) => { release = resolve; });
  }));
  const oldest = await prepare();
  assert.equal(call("revoke", { id, expected: 1 }).skill.approved, null);
  approve();
  assert.equal((await invoke(oldest)).status, 403);

  const pendingDispatch = invoke(await prepare());
  approve();
  assert.equal((await pendingDispatch).status, 403);
  assert.equal(launches, 0);

  const pendingResult = invoke(await prepare());
  await nextTurn();
  assert.equal(launches, 1);
  approve();
  release();
  assert.equal((await pendingResult).status, 403);

  const afterRevocation = invoke(await prepare());
  assert.equal(memory.change(owner, { operation: "edit", id: ref.id, text: "شاهد خصوصی برای آزمون",
    contextAllowed: false }, null), null);
  assert.equal((await afterRevocation).status, 403);
  assert.equal(launches, 1);
});

test("ticket replay, substitution and extra arguments are denied and redacted from owner and tenant audit", async (t) => {
  let release;
  const { db, tenant, peer, skills, actor, request, prepare, invoke } = await toolFixture(t,
    mockSkillExecutor(() => new Promise((resolve) => { release = resolve; })));
  const token = await prepare();
  assert.equal((await skills.tool(actor, { ...request, owner: peer })).status, 400);
  assert.equal((await skills.tool(actor, { operation: "tool-confirm", ticket: token,
    args: { source: "private-argument" } })).status, 400);
  assert.equal((await invoke(token, "tool-confirm", { ...actor, owner: peer })).status, 404);
  assert.equal((await invoke(token, "tool-confirm", { ...actor, session: "second-session" })).status, 404);
  const foreignTenant = openPersonalSkills(db, { tenant: "customer:another", mock: mockSkillExecutor() });
  assert.equal((await foreignTenant.tool(actor, { operation: "tool-audit" })).status, 403);
  assert.deepEqual((await foreignTenant.tool({ ...actor, tenant: "customer:another" },
    { operation: "tool-audit" })).audit, []);
  assert.deepEqual((await skills.tool({ ...actor, owner: peer }, { operation: "tool-audit" })).audit
    .map(({ correlation, skill }) => [correlation, skill]), [[null, null]]);

  const pending = invoke(token);
  assert.equal((await invoke(token)).status, 404);
  await nextTurn();
  release();
  assert.equal((await pending).status, 200);
  assert.equal((await invoke(token)).status, 404);
  const { audit } = await skills.tool(actor, { operation: "tool-audit" });
  assert.equal(audit.filter(({ state }) => state === "completed").length, 1);
  assert.equal(new Set(audit.filter(({ correlation }) => correlation).map(({ correlation }) => correlation)).size, 1);
  assert.ok(audit.every(({ correlation }) => correlation === null || /^[a-f0-9]{64}$/.test(correlation)));
  assert.ok(!JSON.stringify(audit).includes(token));
  assert.ok(!JSON.stringify(audit).includes("private-argument"));
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM private_skill_tool_audit WHERE tenant=? AND ticket=?")
    .get(tenant, token).n === 0);

  // A Phase IV audit row remains readable without returning the former ticket value.
  db.prepare(`INSERT INTO private_skill_tool_audit (tenant,owner,ticket,state,recorded) VALUES(?,?,?,?,?)`)
    .run(tenant, actor.owner, token, "prepared", 1);
  assert.ok(!JSON.stringify(await skills.tool(actor, { operation: "tool-audit" })).includes(token));
});

test("cancel and deadline suppress results and a draining fixture still occupies its owner's slot", async (t) => {
  let release;
  const { skills, actor, request, advance, prepare, invoke } = await toolFixture(t,
    mockSkillExecutor(() => new Promise((resolve) => { release = resolve; })));
  const token = await prepare();
  const pending = invoke(token);
  await nextTurn();
  assert.equal((await invoke(token, "tool-cancel")).status, 200);
  assert.equal((await pending).error, "skill_tool_canceled");
  assert.equal((await skills.tool({ ...actor, session: "second-session" }, request)).status, 409);
  assert.equal((await invoke(token)).status, 404);
  release();
  await nextTurn();

  const expired = invoke(await prepare());
  await nextTurn();
  advance(5_001);
  release();
  assert.equal((await expired).error, "skill_tool_canceled");
  const old = await prepare();
  advance(60_001);
  assert.equal((await invoke(old)).status, 403);
  const { audit } = await skills.tool(actor, { operation: "tool-audit" });
  assert.ok(audit.some(({ state }) => state === "cancel_requested"));
  assert.ok(!audit.some(({ state }) => state === "completed"));
});

test("only the built-in fixture is accepted and audit write errors stop dispatch and publication", async (t) => {
  let launches = 0;
  let release;
  const { db, tenant, id, skills, actor, request, approve, prepare, invoke, call } = await toolFixture(t,
    mockSkillExecutor(() => {
      launches++;
      return new Promise((resolve) => { release = resolve; });
    }));
  const untrusted = openPersonalSkills(db, { tenant, mock: () => assert.fail("untrusted adapter called") });
  assert.equal((await untrusted.tool(actor, request)).status, 403);

  db.exec("DELETE FROM private_skill_approval_grants");
  assert.equal(call("execute", { id, expected: 1 }).status, 200);
  assert.equal((await skills.tool(actor, request)).status, 403);
  approve();

  const token = await prepare();
  const obstruct = (state) => db.exec(`CREATE TEMP TRIGGER obstruct_audit BEFORE INSERT ON private_skill_tool_audit
    WHEN NEW.state='${state}' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END;`);
  obstruct("started");
  assert.equal((await invoke(token)).status, 503);
  assert.equal(launches, 0);
  db.exec("DROP TRIGGER obstruct_audit");

  const pending = invoke(await prepare());
  await nextTurn();
  assert.equal(launches, 1);
  obstruct("completed");
  release();
  assert.equal((await pending).status, 503);
  db.exec("DROP TRIGGER obstruct_audit");
  assert.equal((await invoke(await prepare(), "tool-cancel")).status, 200);
});
