import { randomUUID } from "node:crypto";
import { normalizeMemoryText } from "./memory-context.mjs";

export const memoryImportLimit = 256 * 1024;
const contextWindows = [null, 30, 90, 365];
const kinds = ["note", "preference", "knowledge"];
const validId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function openMemory(db, noteLimit = () => 100) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS personal_notes (
      id TEXT PRIMARY KEY,
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS personal_memory_context_windows (
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      days INTEGER NOT NULL CHECK(days IN (30,90,365))
    );
    CREATE INDEX IF NOT EXISTS personal_notes_owner ON personal_notes(owner, updated DESC, id);
  `);
  db.exec("BEGIN IMMEDIATE");
  try {
    const columns = db.prepare("PRAGMA table_info(personal_notes)").all();
    if (!columns.some(({ name }) => name === "project_id"))
      db.exec(
        "ALTER TABLE personal_notes ADD COLUMN project_id TEXT REFERENCES workspace_projects(id) ON DELETE CASCADE",
      );
    if (!columns.some(({ name }) => name === "kind"))
      db.exec("ALTER TABLE personal_notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'note'");
    if (!columns.some(({ name }) => name === "context_allowed"))
      db.exec("ALTER TABLE personal_notes ADD COLUMN context_allowed INTEGER NOT NULL DEFAULT 0");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const window = db.prepare("SELECT days FROM personal_memory_context_windows WHERE owner=?");
  const setWindow = db.prepare(`INSERT INTO personal_memory_context_windows VALUES(?,?)
    ON CONFLICT(owner) DO UPDATE SET days=excluded.days`);
  const clearWindow = db.prepare("DELETE FROM personal_memory_context_windows WHERE owner=?");
  const contextDays = (owner) => window.get(owner)?.days ?? null;
  const project = db.prepare("SELECT id FROM workspace_projects WHERE id=? AND owner=?");
  const list = db.prepare(`
    SELECT id, text, updated, kind, context_allowed AS contextAllowed FROM personal_notes WHERE owner=? AND project_id IS ?
    ORDER BY updated DESC, id
  `);
  const note = db.prepare(`
    SELECT text FROM personal_notes WHERE owner=? AND project_id IS ? AND id=? AND updated=?
  `);
  const insert = db.prepare(`
    INSERT INTO personal_notes (id, owner, text, updated, project_id, kind, context_allowed)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM personal_notes WHERE owner=?) < ?
  `);
  const update = db.prepare(`
    UPDATE personal_notes SET text=?, updated=MAX(updated+1, ?), kind=?, context_allowed=?
    WHERE owner=? AND project_id IS ? AND id=?
  `);
  const remove = db.prepare(
    "DELETE FROM personal_notes WHERE owner=? AND project_id IS ? AND id=?",
  );
  function ownsScope(owner, projectId) {
    return (
      projectId === null ||
      (typeof projectId === "string" &&
        validId.test(projectId) &&
        Boolean(project.get(projectId, owner)))
    );
  }
  return {
    ownsScope,
    contextDays,
    setContextDays(owner, days) {
      if (!contextWindows.includes(days)) return false;
      if (days === null) clearWindow.run(owner);
      else setWindow.run(owner, days);
      return true;
    },
    contextSince(owner, now = Date.now()) {
      const days = contextDays(owner);
      return days === null ? 0 : now - days * 86_400_000;
    },
    list(owner, projectId = null) {
      return list.all(owner, projectId);
    },
    retrieve(owner, ref) {
      if (
        !ref ||
        typeof ref !== "object" ||
        Object.keys(ref).length !== 3 ||
        typeof ref.id !== "string" ||
        !validId.test(ref.id) ||
        !Number.isSafeInteger(ref.updated) ||
        !ownsScope(owner, ref.projectId)
      )
        return null;
      return note.get(owner, ref.projectId, ref.id, ref.updated)?.text ?? null;
    },
    import(owner, projectId, entries) {
      if (!ownsScope(owner, projectId) || !Array.isArray(entries) || !entries.length || entries.length > 100)
        return "memory_import";
      const notes = entries.map((entry) => ({ text: typeof entry?.text === "string" ? entry.text.trim() : "", kind: entry?.kind ?? "note" }));
      if (notes.some(({ text, kind }) => !text || text.length > 500 || Buffer.byteLength(text) > 2000 || !kinds.includes(kind)))
        return "memory_import";
      db.exec("BEGIN IMMEDIATE");
      try {
        const seen = new Set(list.all(owner, projectId).map(({ text }) => normalizeMemoryText(text)));
        for (const { text, kind } of notes) {
          const key = normalizeMemoryText(text);
          if (seen.has(key)) {
            db.exec("ROLLBACK");
            return "note_duplicate";
          }
          if (!insert.run(randomUUID(), owner, text, Date.now(), projectId, kind, 0, owner, noteLimit(owner)).changes) {
            db.exec("ROLLBACK");
            return "note_cap";
          }
          seen.add(key);
        }
        db.exec("COMMIT");
        return null;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    change(owner, body, projectId = null) {
      const operation = body?.operation;
      if (!["add", "edit", "delete"].includes(operation)) return "invalid";
      if (operation !== "add" && (typeof body.id !== "string" || !validId.test(body.id)))
        return "invalid";
      if (operation === "delete")
        return remove.run(owner, projectId, body.id).changes ? null : "note_missing";
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text || text.length > 500 || Buffer.byteLength(text) > 2000) return "invalid";
      if (body.kind !== undefined && !kinds.includes(body.kind))
        return "invalid";
      if (body.contextAllowed !== undefined && typeof body.contextAllowed !== "boolean")
        return "invalid";
      db.exec("BEGIN IMMEDIATE");
      try {
        const notes = list.all(owner, projectId);
        const existing = operation === "edit" ? notes.find(({ id }) => id === body.id) : null;
        let error;
        if (operation === "edit" && !existing) error = "note_missing";
        else if (
          notes.some(
            (item) =>
              item.id !== existing?.id &&
              normalizeMemoryText(item.text) === normalizeMemoryText(text),
          )
        )
          error = "note_duplicate";
        else {
          const kind = body.kind ?? existing?.kind ?? "note";
          const consent =
            body.contextAllowed === undefined
              ? (existing?.contextAllowed ?? 0)
              : Number(body.contextAllowed);
          const now = Date.now();
          error = existing
            ? update.run(text, now, kind, consent, owner, projectId, existing.id).changes
              ? null
              : "note_missing"
            : insert.run(randomUUID(), owner, text, now, projectId, kind, consent, owner, noteLimit(owner)).changes
              ? null
              : "note_cap";
        }
        db.exec("COMMIT");
        return error;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
