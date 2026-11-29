import { randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

export const intelligenceCategories = ["working_style", "communication", "requirements", "quality",
  "workflows", "project_context", "decisions", "constraints"];

export function openUserIntelligence(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_intelligence (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, project TEXT REFERENCES workspace_projects(id) ON DELETE CASCADE,
      category TEXT NOT NULL, value TEXT NOT NULL, origin TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL, basis TEXT,
      PRIMARY KEY(owner,id)
    );
  `);
  const list = db.prepare(`SELECT id,category,value,origin,enabled,updated,basis
    FROM user_intelligence WHERE owner=? AND project IS ? ORDER BY updated DESC,id`);
  const add = db.prepare(`INSERT INTO user_intelligence(owner,id,project,category,value,origin,updated,basis)
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM user_intelligence WHERE owner=?) < 100`);
  const edit = db.prepare(`UPDATE user_intelligence SET category=?,value=?,origin='confirmed',basis=NULL,updated=MAX(updated+1,?)
    WHERE owner=? AND id=? AND project IS ? AND updated=?`);
  const toggle = db.prepare(`UPDATE user_intelligence SET enabled=?,updated=MAX(updated+1,?)
    WHERE owner=? AND id=? AND project IS ? AND updated=?`);
  const remove = db.prepare("DELETE FROM user_intelligence WHERE owner=? AND id=? AND project IS ? AND updated=?");
  const valid = (category, value) => intelligenceCategories.includes(category) &&
    typeof value === "string" && value.length <= 500 && value.trim().length > 0;
  const reject = { status: 400, error: "skill_invalid" };
  const conflict = { status: 409, error: "skill_version_conflict" };
  function read(owner, project) { return { status: 200, profile: list.all(owner, project).map(({ basis, ...row }) => ({
    ...row, evidenceCount: basis ? JSON.parse(basis).length : 0,
  })), categories: intelligenceCategories }; }
  function append(owner, project, category, value, origin, basis = null) {
    return add.run(owner, randomUUID(), project, category, value, origin, Date.now(), basis, owner).changes
      ? read(owner, project) : { status: 409, error: "skill_cap" };
  }
  return {
    read,
    inference(owner, project, proposal) {
      const value = proposal.title.join(" / ");
      if (list.all(owner, project).some((row) => row.category === proposal.category && row.value === value))
        return conflict;
      return append(owner, project, proposal.category, value, "inferred", JSON.stringify(proposal.refs));
    },
    change(owner, project, body) {
      const { action, id, expected, category, value, enabled } = body;
      if (action === "add")
        return valid(category, value) ? append(owner, project, category, value.trim(), "confirmed") : reject;
      if (!validConversationId(id) || !Number.isSafeInteger(expected)) return reject;
      let change;
      if (action === "edit" && valid(category, value))
        change = edit.run(category, value.trim(), Date.now(), owner, id, project, expected);
      else if (action === "toggle" && typeof enabled === "boolean")
        change = toggle.run(Number(enabled), Date.now(), owner, id, project, expected);
      else if (action === "remove") change = remove.run(owner, id, project, expected);
      else return reject;
      return change.changes ? read(owner, project) : conflict;
    },
  };
}
