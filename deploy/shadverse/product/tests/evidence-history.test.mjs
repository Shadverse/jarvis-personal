import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";
import { openActions } from "../actions.mjs";
import { openConversations } from "../conversations.mjs";
import { openMemory } from "../memory.mjs";
import { openPersonalSkills } from "../personal-skills.mjs";
import { copyState } from "../release.mjs";
import { openWorkflows } from "../workflows.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "jarvis-evidence-"));
  const state = join(root, "state");
  const db = openStore(state);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  await addUser(db, "fixture-owner", randomUUID(), "creator");
  await addUser(db, "fixture-peer", randomUUID(), "member", invite(db));
  const [owner, peer] = db.prepare("SELECT id FROM users ORDER BY id").all().map(({ id }) => id);
  const actions = openActions(db);
  const memory = openMemory(db);
  openConversations(db);
  openWorkflows(db);
  return { root, state, db, owner, peer, memory, actions };
}

test("saved inference review enforces current consent, source scope and durable adaptive revocation", async (t) => {
  const { root, state, db, owner, peer, memory, actions } = await fixture(t);
  const project = actions.execute(owner, { action: "project.create", input: { name: "پروژه آزمایشی" } }).project.id;
  const now = Date.now();
  const skills = openPersonalSkills(db, { clock: () => now });
  const call = (operation, body = {}, who = owner) => skills.change(who, { operation, ...body }, false);
  for (const text of ["عادت گزارش با جدول", "عادت گزارش کوتاه"])
    assert.equal(memory.change(owner, { operation: "add", contextAllowed: true, kind: "preference", text }, project), null);
  const request = { projectId: project, sources: ["notes"], request: "" };
  const [proposal] = call("analyze", request).proposals;
  assert.equal(proposal.explanation.length, 2);
  assert.ok(proposal.explanation.every(({ recorded, status }) => Number.isSafeInteger(recorded) && status === "current"));
  const { skill } = call("propose", { ...request, proposal: proposal.id });
  const [inference] = call("infer", { ...request, proposal: proposal.id }).profile;
  assert.equal(inference.origin, "inferred");
  assert.equal(inference.invalidated, false);
  assert.equal(call("approve", { id: skill.id, expected: 1 }).skill.approved, 1);
  const review = { id: inference.id, projectId: project };
  assert.equal(call("profile-evidence", review, peer).status, 404);
  assert.equal(call("profile-evidence", { ...review, projectId: null }).status, 404);
  const before = call("profile-evidence", review).evidence;
  assert.deepEqual(before, proposal.explanation);

  const ordinary = memory.list(owner, project).find(({ id }) => id === before[1].id);
  assert.equal(memory.change(owner, { operation: "edit", id: ordinary.id, text: "محتوای تغییرکرده",
    contextAllowed: false }, project), null);
  const after = call("profile-evidence", review).evidence;
  assert.equal(after[1].status, "unavailable");
  assert.equal(after[1].recorded, before[1].recorded);
  assert.ok(!JSON.stringify(after).includes("محتوای تغییرکرده"));
  assert.equal(call("profile", { projectId: project }).profile[0].value, "");

  const revocation = { ...review, expected: inference.updated, index: 0 };
  assert.equal(call("profile-revoke-source", revocation, peer).status, 404);
  const revoked = call("profile-revoke-source", revocation);
  assert.equal(revoked.evidence[0].status, "revoked");
  assert.equal(revoked.evidence[0].preview, undefined);
  assert.equal(revoked.profile[0].invalidated, true);
  assert.equal(call("profile-revoke-source", revocation).status, 409);
  assert.equal(call("execute", { id: skill.id, expected: 1 }).error, "skill_evidence_stale");
  assert.deepEqual(call("analyze", request).proposals, []);
  assert.ok(!call("discover").evidence.some(({ id }) => id === before[0].id));
  assert.ok(memory.list(owner, project).some(({ id }) => id === before[0].id));

  const recoveredState = join(root, "recovered");
  await copyState(state, recoveredState, true);
  const recovered = openStore(recoveredState);
  try {
    const restored = openPersonalSkills(recovered);
    assert.equal(restored.change(owner, { operation: "profile-evidence", ...review }).evidence[0].status, "revoked");
    assert.equal(restored.detail(owner, skill.id).skill.approved, null);
  } finally { recovered.close(); }
});

test("Phase II aggregates migrate additively and new run feedback stays versioned, private and durable", async (t) => {
  const { root, state, db, owner, peer, memory } = await fixture(t);
  db.exec(`
    CREATE TABLE personal_skills (owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL,latest INTEGER NOT NULL,approved INTEGER,PRIMARY KEY(owner,id));
    CREATE TABLE personal_skill_versions (owner INTEGER NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,
      recipe TEXT NOT NULL,manifest TEXT NOT NULL,title TEXT NOT NULL,evidence TEXT NOT NULL,
      created INTEGER NOT NULL,change_kind TEXT NOT NULL,restored_from INTEGER,
      runs INTEGER NOT NULL DEFAULT 0,last_run INTEGER,
      PRIMARY KEY(owner,id,version),FOREIGN KEY(owner,id) REFERENCES personal_skills(owner,id) ON DELETE CASCADE);
  `);
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='personal_skill_runs'").get(), undefined);
  let now = Date.now();
  const skills = openPersonalSkills(db, { clock: () => now });
  const call = (operation, body = {}, who = owner) => skills.change(who, { operation, ...body }, false);
  memory.change(owner, { operation: "add", text: "یادداشت محرمانهٔ مالک", contextAllowed: true }, null);
  const [{ kind, id: sourceId, revision }] = call("discover").evidence;
  const { skill: draft } = call("generate", { title: "نسخهٔ سازگار", recipe: "style", evidence: [{ kind, id: sourceId, revision }] });
  const id = draft.id;
  // Phase II stored totals without individual IDs. Simulate their presence explicitly.
  db.prepare("UPDATE personal_skill_versions SET runs=3,last_run=? WHERE owner=? AND id=? AND version=1").run(now, owner, id);
  assert.deepEqual(call("timeline", { id }).timeline.runs, []);
  assert.equal(call("approve", { id, expected: 1 }).skill.approved, 1);
  const first = call("execute", { id, expected: 1 }).result.run;
  const second = call("execute", { id, expected: 1 }).result.run;
  assert.notEqual(first.id, second.id);
  assert.equal(first.started, now);
  assert.equal(first.version, 1);
  const feedback = { id, runId: first.id, expected: first.updated, outcome: "needs_revision", text: "اصلاح بازخورد شخصی" };
  assert.equal(call("timeline", { id }, peer).status, 404);
  assert.equal(call("run-feedback", feedback, peer).status, 404);
  assert.equal(call("run-feedback", feedback).run.feedback, feedback.text);
  assert.equal(call("run-feedback", feedback).status, 409);
  assert.deepEqual(call("timeline", { id }).timeline.runs.map(({ outcome }) => outcome).sort(), ["needs_revision", null]);
  assert.ok(!JSON.stringify(call("timeline", { id })).includes("یادداشت محرمانهٔ مالک"));

  const revised = call("revise-instructions", { id, expected: 1, guidance: "خلاصه را با یک بند شروع کن." }).skill;
  assert.equal(revised.approved, null);
  assert.equal(revised.latest, 2);
  assert.equal(revised.versions[1].guidance, undefined);
  assert.equal(call("execute", { id, expected: 2 }).error, "skill_not_approved");
  call("approve", { id, expected: 2 });
  now += 1000;
  for (let i = 0; i < 21; i++) {
    const output = call("execute", { id, expected: 2 }).result;
    assert.equal(output.guidance, "خلاصه را با یک بند شروع کن.");
    assert.equal(output.run.version, 2);
  }
  const page = call("timeline", { id }).timeline;
  const older = call("timeline", { id, cursor: page.next }).timeline;
  assert.equal(page.runs.length, 20);
  assert.equal(older.next, null);
  assert.equal(new Set([...page.runs, ...older.runs].map((item) => item.id)).size, 23);
  const comparison = call("compare", { id, expected: 2, target: 1 }).comparison;
  assert.equal(comparison.guidanceChanged, true);
  assert.equal(comparison.performanceBefore.legacyUntracked, 3);
  assert.equal(comparison.performanceBefore.needsRevision, 1);
  assert.equal(comparison.performanceAfter.tracked, 21);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);

  const restoredPath = join(root, "restored");
  await copyState(state, restoredPath, true);
  const recovered = openStore(restoredPath);
  try {
    const restored = openPersonalSkills(recovered);
    assert.equal(restored.detail(owner, id).skill.approved, null);
    assert.equal(restored.change(owner, { operation: "compare", id, expected: 2, target: 1 }).comparison.performanceBefore.needsRevision, 1);
    assert.equal(restored.change(owner, { operation: "timeline", id }).timeline.runs.length, 20);
  } finally { recovered.close(); }
});
