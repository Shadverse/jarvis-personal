import { randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

export const skillOutcomes = ["helpful", "needs_revision", "unsuccessful"];
const pageSize = 20;

export function openSkillRuns(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS personal_skill_runs (
      owner INTEGER NOT NULL, skill TEXT NOT NULL, version INTEGER NOT NULL,
      id TEXT NOT NULL UNIQUE, started INTEGER NOT NULL, updated INTEGER NOT NULL,
      outcome TEXT CHECK(outcome IN ('helpful','needs_revision','unsuccessful')), feedback TEXT NOT NULL DEFAULT '',
      FOREIGN KEY(owner,skill,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS personal_skill_runs_timeline ON personal_skill_runs(owner,skill,started DESC,id DESC);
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
  return {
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
      return { ...counts, legacyUntracked: Math.max(0, total - counts.tracked) };
    },
  };
}
