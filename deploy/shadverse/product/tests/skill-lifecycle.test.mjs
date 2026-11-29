import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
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
