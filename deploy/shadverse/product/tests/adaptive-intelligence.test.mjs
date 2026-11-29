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
import { openWorkflows } from "../workflows.mjs";
import { openPersonalSkills } from "../personal-skills.mjs";
import { adaptiveIntent } from "../adaptive-analysis.mjs";

const discover = "بر اساس فعالیت‌های گذشته من، مهارت‌های اختصاصی من را استخراج کن.";
const corrections = "از اصلاحاتی که روی کارها انجام داده‌ام، مهارت جدید بساز.";
const improve = "مهارت‌های من را بر اساس تجربیات جدید به‌روزرسانی کن.";
test("Persian requests resolve to local intents", () => {
  assert.deepEqual([discover, corrections, improve].map(adaptiveIntent), ["discover", "corrections", "improve"]);
  assert.equal(adaptiveIntent("سلام، امروز هوا چطور است؟"), null);
});

test("adaptive proposals enforce consent, source pins, project ownership and expiring approval", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-adaptive-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = openStore(dir);
  t.after(() => db.close());
  await addUser(db, "fixture-owner", randomUUID(), "creator");
  await addUser(db, "fixture-peer", randomUUID(), "member", invite(db));
  const [owner, peer] = db.prepare("SELECT id FROM users ORDER BY id").all().map(({ id }) => id);
  const actions = openActions(db);
  const notes = openMemory(db);
  const conversations = openConversations(db);
  const workflows = openWorkflows(db);
  let now = Date.now();
  const skills = openPersonalSkills(db, { clock: () => now });
  const call = (operation, body = {}, user = owner) => skills.change(user, { operation, ...body }, false);
  const project = actions.execute(owner, { action: "project.create", input: { name: "بررسی پروژه" } }).project.id;
  const other = actions.execute(owner, { action: "project.create", input: { name: "پروژه دیگر" } }).project.id;
  const saveNote = (text, contextAllowed) =>
    notes.change(owner, { operation: "add", text, kind: "preference", contextAllowed }, project);
  saveNote("گزارش با جدول خلاصه", true);
  saveNote("نسخهٔ گزارش را کوتاه بنویس", true);
  saveNote("گزارش ممنوع", false);
  const due = now + 1000;
  workflows.change(owner, { operation: "schedule", projectId: project, due, cadence: "daily", notify: true });
  workflows.tick(due);
  workflows.tick(due + 86_400_000);
  for (const request of ["اصلاح کن گزارش خلاصه باشد", "اصلاح کن گزارش تاریخ داشته باشد", "اصلاح کن گزارش خلاصه باشد"])
    conversations.record(owner, request, "محتوای پاسخ باید خصوصی بماند", project);
  conversations.record(owner, "اصلاح کن پروژهٔ دیگر را بررسی کن", "پاسخ", other);
  const scope = { projectId: project, request: discover, sources: ["notes", "activity", "conversations"] };
  assert.equal(call("analyze", { ...scope, sources: [] }).status, 400);
  assert.equal(call("analyze", scope, peer).status, 404);
  const suggestions = call("analyze", scope).proposals;
  assert.ok(suggestions.some(({ pattern, count }) => pattern === "workflow" && count === 2));
  assert.equal(suggestions.find(({ pattern }) => pattern === "style").count, 2);
  assert.equal(suggestions.find(({ pattern }) => pattern === "corrections").count, 2);
  assert.ok(!JSON.stringify(suggestions).includes("محتوای پاسخ"));
  assert.deepEqual(call("analyze", { ...scope, request: corrections, projectId: other }).proposals, []);
  assert.deepEqual(call("analyze", { ...scope, request: corrections, sources: ["notes"] }).proposals, []);

  const proposal = suggestions.find(({ pattern }) => pattern === "style");
  const draft = call("propose", { ...scope, proposal: proposal.id }).skill;
  const id = draft.id;
  const context = { projectId: project, request: "ساخت گزارش برای تیم" };
  assert.equal(draft.approved, null);
  assert.equal(call("execute", { id, expected: 1 }).error, "skill_not_approved");
  assert.equal(call("propose", { ...scope, proposal: proposal.id }).error, "skill_duplicate");
  assert.deepEqual(call("recommend", context).recommendations, []);
  assert.equal(call("approve", { id, expected: 1 }).skill.approved, 1);
  assert.equal(call("recommend", context).recommendations[0].id, id);
  assert.deepEqual(call("recommend", { ...context, projectId: other }).recommendations, []);
  const executed = call("execute", { id, expected: 1 });
  assert.equal(executed.status, 200);
  const run = executed.result.run;
  assert.equal(call("run-feedback", { id, runId: run.id, expected: run.updated, outcome: "needs_revision",
    text: "نیازمند یک مقدمه" }).status, 200);
  call("feedback", { id, expected: 1, target: 1, text: "", outcome: "needs_revision" });

  const inferred = call("infer", { ...scope, proposal: proposal.id }).profile[0];
  assert.equal(inferred.origin, "inferred");
  assert.equal(inferred.evidenceCount, 2);
  assert.equal(call("profile", { projectId: other }).profile.length, 0);
  assert.equal(call("profile", { projectId: project }, peer).status, 404);
  const edit = { projectId: project, action: "edit", id: inferred.id, expected: inferred.updated,
    category: "communication", value: "گزارش کوتاه" };
  const confirmed = call("profile-change", edit).profile[0];
  assert.equal(confirmed.origin, "confirmed");
  assert.equal(call("profile-change", edit).status, 409);
  const ranked = call("recommend", context).recommendations[0].score;
  const disabled = call("profile-change", { projectId: project, action: "toggle", id: confirmed.id,
    expected: confirmed.updated, enabled: false }).profile[0];
  assert.equal(ranked, call("recommend", context).recommendations[0].score + 1);
  assert.deepEqual(call("profile-change", { projectId: project, action: "remove", id: disabled.id,
    expected: disabled.updated }).profile, []);

  now += 31 * 86_400_000;
  assert.equal(call("execute", { id, expected: 1 }).error, "skill_expired");
  assert.deepEqual(call("recommend", context).recommendations, []);
  assert.equal(call("approve", { id, expected: 1 }).skill.expired, false);
  saveNote("گزارش جدید باید منبع داشته باشد", true);
  const changed = call("analyze", { ...scope, request: improve }).proposals.find(({ pattern }) => pattern === "style");
  assert.equal(changed.related.outcome, "needs_revision");
  assert.equal(changed.related.performance.needsRevision, 1);
  assert.equal(call("propose", { ...scope, request: improve, proposal: proposal.id, id, expected: 1 }).error, "skill_evidence_stale");
  const revised = call("propose", { ...scope, request: improve, proposal: changed.id, id, expected: 1 }).skill;
  assert.equal(revised.approved, null);
  assert.equal(revised.latest, 2);
  const { comparison } = call("compare", { id, expected: 2, target: 1 });
  assert.equal(comparison.added, 1);
  assert.equal(comparison.outcomeBefore, "needs_revision");
  assert.equal(comparison.outcomeAfter, null);
  assert.equal(call("compare", { id, expected: 2, target: 1 }, peer).status, 404);
  call("profile-change", { projectId: project, action: "add", category: "constraints", value: "محلی و خصوصی" });
  const reopened = openStore(dir);
  try {
    const reloaded = openPersonalSkills(reopened);
    assert.equal(reloaded.detail(owner, id).skill.versions[1].outcome, "needs_revision");
    assert.equal(reloaded.change(owner, { operation: "profile", projectId: project }).profile[0].value, "محلی و خصوصی");
  } finally { reopened.close(); }
});
