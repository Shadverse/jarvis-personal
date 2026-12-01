import { randomUUID } from "node:crypto";

const pageSize = 25;
export const validConversationId = (value) =>
  typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(value);

export function openConversations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversation_turns (
      id INTEGER PRIMARY KEY,
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      reply TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS conversation_turns_owner ON conversation_turns(owner, id);
    CREATE TABLE IF NOT EXISTS conversation_threads (
      id TEXT PRIMARY KEY,
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT,
      title TEXT NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS conversation_threads_owner ON conversation_threads(owner, updated);
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = db.prepare("PRAGMA table_info(conversation_turns)").all();
    if (!columns.some(({ name }) => name === "project_id"))
      db.exec("ALTER TABLE conversation_turns ADD COLUMN project_id TEXT");
    if (!columns.some(({ name }) => name === "thread_id"))
      db.exec("ALTER TABLE conversation_turns ADD COLUMN thread_id TEXT REFERENCES conversation_threads(id) ON DELETE CASCADE");
    if (!columns.some(({ name }) => name === "nabeghe_context"))
      db.exec("ALTER TABLE conversation_turns ADD COLUMN nabeghe_context INTEGER NOT NULL DEFAULT 0");
    db.exec("CREATE INDEX IF NOT EXISTS conversation_turns_thread ON conversation_turns(owner, thread_id, id)");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const thread = db.prepare("SELECT id,title,project_id AS projectId,updated FROM conversation_threads WHERE owner=? AND id=?");
  const turn = db.prepare(`SELECT reply, project_id AS projectId, thread_id AS threadId
    FROM conversation_turns WHERE owner=? AND id=?`);
  const insert = db.prepare(`
    INSERT INTO conversation_turns (owner, message, reply, created, project_id, thread_id, nabeghe_context)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id, message, reply, created
  `);
  const latest = db.prepare(`
    SELECT id, message, reply, created FROM conversation_turns
    WHERE owner=? AND thread_id IS ? ORDER BY id DESC LIMIT ?
  `);
  const nabegheContext = db.prepare(`
    SELECT message, reply FROM conversation_turns
    WHERE owner=? AND project_id IS ? AND thread_id IS ? AND nabeghe_context=1
    ORDER BY id DESC LIMIT 4
  `);
  const earlier = db.prepare(`
    SELECT id, message, reply, created FROM conversation_turns
    WHERE owner=? AND thread_id IS ? AND id<? ORDER BY id DESC LIMIT ?
  `);
  const recentQuestions = db.prepare(`
    SELECT id, message, created FROM conversation_turns
    WHERE owner=? AND project_id IS ? AND thread_id IS ? AND length(message)<=500 ORDER BY id DESC LIMIT 100
  `);
  const updateTime = db.prepare("UPDATE conversation_threads SET updated=? WHERE owner=? AND id=?");
  const add = db.prepare("INSERT INTO conversation_threads (id,owner,project_id,title,updated) VALUES (?,?,?,?,?)");
  const rename = db.prepare("UPDATE conversation_threads SET title=?,updated=? WHERE owner=? AND id=?");
  const remove = db.prepare("DELETE FROM conversation_threads WHERE owner=? AND id=?");
  const list = db.prepare(`
    SELECT c.id,c.title,c.project_id AS projectId,c.updated FROM conversation_threads c
    WHERE c.owner=? AND (
      ?='' OR instr(lower(c.title),lower(?))>0 OR EXISTS (
        SELECT 1 FROM conversation_turns t WHERE t.owner=c.owner AND t.thread_id=c.id
          AND (instr(lower(t.message),lower(?))>0 OR instr(lower(t.reply),lower(?))>0)
      )
    ) ORDER BY c.updated DESC, c.id DESC LIMIT 100
  `);
  return {
    turn(owner, id) {
      return turn.get(owner, id);
    },
    thread(owner, id) {
      return thread.get(owner, id);
    },
    list(owner, query) {
      return list.all(owner, query, query, query, query);
    },
    create(owner, projectId, title) {
      if (db.prepare("SELECT COUNT(*) AS n FROM conversation_threads WHERE owner=?").get(owner).n >= 100)
        return null;
      const id = randomUUID();
      add.run(id, owner, projectId, title, Date.now());
      return thread.get(owner, id);
    },
    rename(owner, id, title) {
      return rename.run(title, Date.now(), owner, id).changes ? thread.get(owner, id) : null;
    },
    remove(owner, id) {
      return Boolean(remove.run(owner, id).changes);
    },
    recentQuestions(owner, projectId, threadId = null) {
      return recentQuestions.all(owner, projectId, threadId);
    },
    nabegheContext(owner, projectId, threadId) {
      return nabegheContext.all(owner, projectId, threadId).reverse();
    },
    record(owner, message, reply, projectId = null, threadId = null, nabegheContext = false) {
      if (threadId && !updateTime.run(Date.now(), owner, threadId).changes) return null;
      return insert.get(owner, message, reply, Date.now(), projectId, threadId, Number(nabegheContext));
    },
    page(owner, before, threadId = null) {
      const rows = before === null
        ? latest.all(owner, threadId, pageSize + 1)
        : earlier.all(owner, threadId, before, pageSize + 1);
      const turns = rows.slice(0, pageSize).reverse();
      return { turns, before: rows.length > pageSize ? turns[0].id : null };
    },
  };
}
