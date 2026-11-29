import { randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

export const skillOutcomes = ["helpful", "needs_revision", "unsuccessful"];
const pageSize = 20;
const day = 86_400_000;
const retentionChoices = [null, 30, 90, 365];

export function openSkillRuns(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS personal_skill_runs (
      owner INTEGER NOT NULL, skill TEXT NOT NULL, version INTEGER NOT NULL,
      id TEXT NOT NULL UNIQUE, started INTEGER NOT NULL, updated INTEGER NOT NULL,
      outcome TEXT CHECK(outcome IN ('helpful','needs_revision','unsuccessful')), feedback TEXT NOT NULL DEFAULT '',
      FOREIGN KEY(owner,skill,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS personal_skill_runs_timeline ON personal_skill_runs(owner,skill,started DESC,id DESC);
    CREATE TABLE IF NOT EXISTS personal_skill_run_retention (
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      days INTEGER CHECK(days IN (30,90,365))
    );
    CREATE TABLE IF NOT EXISTS personal_skill_pruned_runs (
      owner INTEGER NOT NULL, skill TEXT NOT NULL, version INTEGER NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(owner,skill,version),
      FOREIGN KEY(owner,skill,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS personal_skill_runs_owner_age ON personal_skill_runs(owner,started);
    CREATE INDEX IF NOT EXISTS personal_skill_runs_version ON personal_skill_runs(owner,skill,version);
  `);
  const insert = db.prepare("INSERT INTO personal_skill_runs(owner,skill,version,id,started,updated) VALUES(?,?,?,?,?,?)");
  const find = db.prepare(`SELECT id,version,started,updated,outcome,feedback FROM personal_skill_runs
    WHERE owner=? AND skill=? AND id=?`);
  const page = db.prepare(`SELECT id,version,started,updated,outcome,feedback FROM personal_skill_runs
    WHERE owner=? AND skill=? AND (started,id)<(?,?) ORDER BY started DESC,id DESC LIMIT ${pageSize + 1}`);
  const update = db.prepare(`UPDATE personal_skill_runs
    SET outcome=?,feedback=?,updated=MAX(updated+1,?) WHERE owner=? AND skill=? AND id=? AND updated=?`);
  const summary = db.prepare(`SELECT COUNT(*) AS tracked, COUNT(outcome) AS rated,
    COUNT(CASE WHEN outcome='helpful' THEN 1 END) AS helpful,
    COUNT(CASE WHEN outcome='needs_revision' THEN 1 END) AS needsRevision,
    COUNT(CASE WHEN outcome='unsuccessful' THEN 1 END) AS unsuccessful
    FROM personal_skill_runs WHERE owner=? AND skill=? AND version=?`);
  const policy = db.prepare("SELECT days FROM personal_skill_run_retention WHERE owner=?");
  const savePolicy = db.prepare(`INSERT INTO personal_skill_run_retention VALUES(?,?)
    ON CONFLICT(owner) DO UPDATE SET days=excluded.days`);
  const due = db.prepare(`SELECT p.owner FROM personal_skill_run_retention p WHERE p.days IS NOT NULL AND EXISTS
    (SELECT 1 FROM personal_skill_runs r WHERE r.owner=p.owner AND r.started<=? - p.days * ${day}) ORDER BY p.owner LIMIT 25`);
  const pruneCounts = db.prepare(`INSERT INTO personal_skill_pruned_runs(owner,skill,version,count)
    SELECT owner,skill,version,COUNT(*) FROM personal_skill_runs WHERE owner=? AND started<=? GROUP BY skill,version
    ON CONFLICT(owner,skill,version) DO UPDATE SET count=count+excluded.count`);
  const drop = db.prepare("DELETE FROM personal_skill_runs WHERE owner=? AND started<=?");
  const pruned = db.prepare("SELECT count FROM personal_skill_pruned_runs WHERE owner=? AND skill=? AND version=?");
  const getRetention = (owner) => policy.get(owner)?.days ?? null;
  // Caller owns the write transaction, so the counts and deletion commit together.
  function prune(owner, now) {
    const days = getRetention(owner);
    if (days === null) return 0;
    const cutoff = now - days * day;
    pruneCounts.run(owner, cutoff);
    return drop.run(owner, cutoff).changes;
  }
  return {
    retention(owner) { return { status: 200, retention: { days: getRetention(owner), options: retentionChoices } }; },
    setRetention(owner, { days, expected, acknowledged }, now) {
      if (!retentionChoices.includes(days) || !retentionChoices.includes(expected) ||
          acknowledged !== (days !== null)) return { status: 400, error: "skill_invalid" };
      if (getRetention(owner) !== expected) return { status: 409, error: "skill_version_conflict" };
      const previouslyExpired = prune(owner, now);
      savePolicy.run(owner, days);
      const removed = previouslyExpired + prune(owner, now);
      return { status: 200, retention: { days, options: retentionChoices, removed } };
    },
    prune,
    pruneDue(now) {
      for (const { owner } of due.all(now)) prune(owner, now);
    },
    record(owner, skill, version, now) {
      const id = randomUUID();
      insert.run(owner, skill, version, id, now, now);
      return { id, version, started: now, updated: now, outcome: null, feedback: "" };
    },
    history(owner, skill, cursor) {
      if (cursor !== undefined && !validConversationId(cursor)) return { status: 400, error: "skill_invalid" };
      const before = cursor === undefined ? null : find.get(owner, skill, cursor);
      if (cursor !== undefined && !before) return { status: 404, error: "skill_missing" };
      const rows = page.all(owner, skill, before?.started ?? Number.MAX_SAFE_INTEGER, before?.id ?? "");
      return { status: 200, timeline: { runs: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].id : null } };
    },
    feedback(owner, skill, { runId, expected, outcome, text }, now) {
      if (!validConversationId(runId) || !Number.isSafeInteger(expected) || typeof text !== "string" ||
          text.length > 500 || (outcome !== null && !skillOutcomes.includes(outcome)))
        return { status: 400, error: "skill_invalid" };
      const existing = find.get(owner, skill, runId);
      if (!existing) return { status: 404, error: "skill_missing" };
      if (!update.run(outcome, text.trim(), now, owner, skill, runId, expected).changes)
        return { status: 409, error: "skill_version_conflict" };
      return { status: 200, run: find.get(owner, skill, runId) };
    },
    summary(owner, skill, version, total) {
      const counts = summary.get(owner, skill, version);
      const expired = pruned.get(owner, skill, version)?.count ?? 0;
      return { ...counts, expired, legacyUntracked: Math.max(0, total - counts.tracked - expired) };
    },
  };
}
