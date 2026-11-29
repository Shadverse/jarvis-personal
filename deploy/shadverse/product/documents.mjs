import { randomUUID } from "node:crypto";
import { documentKind, plainFormats } from "./document-analysis.mjs";

const maxBytes = 1024 * 1024;
export const documentBodyLimit = Math.ceil(maxBytes / 3) * 4 + 4096;
const filename =
  /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _.()-]{0,79}\.(?:txt|md|csv|pdf|docx|xlsx|pptx|png|jpe?g|webp|mp4|webm|wav|opus|mp3)$/iu;
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const base64 = /^[A-Za-z0-9+/]+={0,2}$/;
const decoder = new TextDecoder("utf-8", { fatal: true });

export function openDocuments(db, processor, limits = () => ({ files: 50, storageBytes: 10485760 }), media, ocr) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS private_documents (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, bytes INTEGER NOT NULL, payload BLOB NOT NULL, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS private_document_ocr (
      document TEXT NOT NULL REFERENCES private_documents(id) ON DELETE CASCADE,
      language TEXT NOT NULL CHECK(language IN ('fas','eng')),
      text TEXT NOT NULL CHECK(length(text) <= 16000),
      PRIMARY KEY(document,language)
    );
    CREATE INDEX IF NOT EXISTS private_documents_owner ON private_documents(owner, created DESC, id);
  `);
  if (!db.prepare("PRAGMA table_info(private_documents)").all().some(({ name }) => name === "project_id"))
    db.exec("ALTER TABLE private_documents ADD COLUMN project_id TEXT REFERENCES workspace_projects(id) ON DELETE SET NULL");
  db.exec("CREATE INDEX IF NOT EXISTS private_documents_project ON private_documents(owner,project_id,created)");
  const project = db.prepare("SELECT 1 FROM workspace_projects WHERE owner=? AND id=?");
  const list = db.prepare(
    `SELECT id,name,bytes,created,project_id AS projectId FROM private_documents d
      WHERE owner=? AND (?=1 OR project_id IS ?) AND (project_id IS NULL OR EXISTS (
        SELECT 1 FROM workspace_projects p WHERE p.id=d.project_id AND p.owner=d.owner))
      ORDER BY created DESC,id`,
  );
  const get = db.prepare(`SELECT name,payload,project_id AS projectId FROM private_documents d
    WHERE owner=? AND id=? AND (project_id IS NULL OR EXISTS (
      SELECT 1 FROM workspace_projects p WHERE p.id=d.project_id AND p.owner=d.owner))`);
  const indexOcr = db.prepare(`INSERT INTO private_document_ocr(document,language,text)
    SELECT id,?,? FROM private_documents WHERE id=? AND owner=? AND project_id IS ?
    ON CONFLICT(document,language) DO UPDATE SET text=excluded.text`);
  const move = db.prepare("UPDATE private_documents SET project_id=? WHERE owner=? AND id=?");
  const remove = db.prepare("DELETE FROM private_documents WHERE owner=? AND id=?");
  const insert = db.prepare(`
    INSERT INTO private_documents (id, owner, name, bytes, payload, created, project_id)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE
      (SELECT COUNT(*) < ? AND COALESCE(SUM(bytes), 0) + ? <= ?
       FROM private_documents WHERE owner=?)
  `);
  return {
    list(owner, projectId) {
      return list.all(owner, Number(projectId === undefined), projectId ?? null);
    },
    get(owner, id) {
      return typeof id === "string" && idPattern.test(id) ? get.get(owner, id) : null;
    },
    indexOcr(owner, id, projectId, result) {
      const text = result.passages.map((passage) => passage.text).join("\n").slice(0, 16000);
      return Boolean(indexOcr.run(result.language, text, id, owner, projectId).changes);
    },
    async change(owner, body) {
      const projectId = body?.projectId ?? null;
      if (["add", "move"].includes(body?.operation) && projectId !== null &&
          (typeof projectId !== "string" || !project.get(owner, projectId))) return "project_missing";
      if (body?.operation === "move") {
        if (!Object.hasOwn(body, "projectId") || typeof body.id !== "string" || !idPattern.test(body.id))
          return "file_invalid";
        return move.run(projectId, owner, body.id).changes ? null : "file_missing";
      }
      if (body?.operation === "delete") {
        if (typeof body.id !== "string" || !idPattern.test(body.id)) return "file_missing";
        return remove.run(owner, body.id).changes ? null : "file_missing";
      }
      if (
        body?.operation !== "add" ||
        typeof body.name !== "string" ||
        !filename.test(body.name) ||
        typeof body.content !== "string" ||
        body.content.length > documentBodyLimit ||
        !base64.test(body.content)
      )
        return "file_invalid";
      const bytes = Buffer.from(body.content, "base64");
      if (!bytes.length || bytes.length > maxBytes || bytes.toString("base64") !== body.content)
        return "file_invalid";
      const kind = documentKind(body.name);
      if (plainFormats.includes(kind)) {
        try {
          const text = decoder.decode(bytes);
          if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return "file_invalid";
        } catch {
          return "file_invalid";
        }
      } else if (processor?.read.includes(kind)) {
        const validated = await processor.run({
          operation: "extract",
          kind,
          content: body.content,
        });
        if (validated.error) return validated.error;
      } else {
        const intake = [media, ocr].find((worker) => worker?.inputFormats.includes(kind));
        if (!intake) return "file_processor";
        if (!intake.acceptsUpload(kind, bytes)) return "file_invalid";
      }
      if (projectId !== null && !project.get(owner, projectId)) return "project_missing";
      const { files, storageBytes } = limits(owner);
      return insert.run(
        randomUUID(),
        owner,
        body.name,
        bytes.length,
        bytes,
        Date.now(),
        projectId,
        files,
        bytes.length,
        storageBytes,
        owner,
      ).changes
        ? null
        : "file_cap";
    },
  };
}
