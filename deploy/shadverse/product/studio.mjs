import { createHash, randomUUID } from "node:crypto";
import { documentReport, reportTypes } from "./document-report.mjs";

const report = "document.report";
const provider = Object.freeze({
  id: "local-documents", revision: "document-report@1", version: 1, transport: "local",
  authorized: true, priceMicros: 0, licensing: "operator-reviewed-document-worker",
});
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const unavailable = ["image.generate", "video.generate", "audio.generate", "music.generate"];
const day = 86_400_000;
const dailyAttempts = 10;
const maxAttempts = 2;

export function openStudio(db, documents, processor, safety = () => undefined) {
  const formats = (processor?.write ?? []).filter((format) => Object.hasOwn(reportTypes, format));
  const registry = {
    version: 1, policy: "free-first", maxArtifactBytes: 2 * 1024 * 1024,
    providers: formats.length ? [provider] : [],
    capabilities: [
      { id: report, state: formats.length ? "available" : "provider_disabled", formats },
      ...unavailable.map((id) => ({ id, state: "provider_disabled", formats: [] })),
    ],
  };
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_jobs (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL, format TEXT NOT NULL, rtl INTEGER NOT NULL, created INTEGER NOT NULL,
      state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, result BLOB
    );
    CREATE INDEX IF NOT EXISTS studio_jobs_owner ON studio_jobs(owner, created);
    CREATE TABLE IF NOT EXISTS studio_usage (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, window INTEGER NOT NULL,
      attempts INTEGER NOT NULL, PRIMARY KEY (owner,window)
    );
    UPDATE studio_jobs SET state='failed' WHERE state='running';
  `);
  const columns = db.prepare("PRAGMA table_info(studio_jobs)").all().map(({ name }) => name);
  if (!columns.includes("adapter")) db.exec("ALTER TABLE studio_jobs ADD COLUMN adapter TEXT NOT NULL DEFAULT 'document-report@1'");
  if (!columns.includes("sha256")) db.exec("ALTER TABLE studio_jobs ADD COLUMN sha256 TEXT");
  const rows = db.prepare(`SELECT id,format,created,state,attempts,adapter,sha256,length(result) AS bytes
    FROM studio_jobs WHERE owner=? ORDER BY created DESC,id`);
  const next = db.prepare("SELECT id,owner,source,format,rtl,adapter FROM studio_jobs WHERE state='queued' ORDER BY created,id LIMIT 1");
  const start = db.prepare("UPDATE studio_jobs SET state='running' WHERE id=? AND state='queued'");
  const finish = db.prepare("UPDATE studio_jobs SET state=?,result=?,sha256=? WHERE id=? AND state='running'");
  const retry = db.prepare("UPDATE studio_jobs SET state='queued' WHERE id=? AND owner=? AND state='failed' AND attempts<? AND adapter=?");
  const charge = db.prepare(`INSERT INTO studio_usage VALUES (?,?,1)
    ON CONFLICT (owner,window) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`);
  const usage = db.prepare("SELECT attempts FROM studio_usage WHERE owner=? AND window=?");
  const increment = db.prepare("UPDATE studio_jobs SET attempts=attempts+1 WHERE id=?");
  const insert = db.prepare(`INSERT INTO studio_jobs (id,owner,source,format,rtl,created,state,attempts,adapter)
    SELECT ?,?,?,?,?,?,'queued',0,? WHERE (SELECT count(*) FROM studio_jobs WHERE owner=?) < 12`);
  const cancel = db.prepare("UPDATE studio_jobs SET state='canceled' WHERE id=? AND owner=? AND state IN ('queued','running')");
  const remove = db.prepare("DELETE FROM studio_jobs WHERE id=? AND owner=? AND state IN ('canceled','failed','completed')");
  const pauseJobs = db.prepare("UPDATE studio_jobs SET state='canceled' WHERE state IN ('queued','running')");
  const artifact = db.prepare("SELECT format,result,sha256 FROM studio_jobs WHERE owner=? AND id=? AND state='completed'");
  let worker = null;
  async function drain() {
    if (worker || safety()?.aborted) return;
    const job = next.get();
    if (!job || !start.run(job.id).changes) return;
    const controller = new AbortController();
    worker = { id: job.id, controller };
    try {
      const source = documents.get(job.owner, job.source);
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18_000), safety()].filter(Boolean));
      const output = source && job.adapter === provider.revision && formats.includes(job.format) && await documentReport(source, processor, job.format, Boolean(job.rtl), signal);
      const bytes = !signal.aborted && output?.bytes;
      finish.run(bytes ? "completed" : "failed", bytes || null, bytes ? digest(bytes) : null, job.id);
    } catch {
      finish.run("failed", null, null, job.id);
    } finally {
      worker = null;
      queueMicrotask(kick);
    }
  }
  function kick() {
    void drain().catch(() => console.error("Studio queue processing failed."));
  }
  function view(owner) {
    return {
      registry, jobs: rows.all(owner), sources: documents.list(owner),
      quota: { dailyAttempts, used: usage.get(owner, Math.floor(Date.now() / day))?.attempts ?? 0, chargedMicros: 0 },
    };
  }
  if (safety()?.aborted) pauseJobs.run();
  kick();
  return {
    view,
    pause() {
      pauseJobs.run();
      worker?.controller.abort();
    },
    artifact(owner, id) {
      const value = artifact.get(owner, id);
      if (!value?.result) return undefined;
      const sha256 = digest(value.result);
      return value.sha256 && value.sha256 !== sha256 ? null : { ...value, sha256 };
    },
    change(owner, body) {
      const operation = body?.operation;
      if (operation === "cancel" || operation === "delete") {
        if (typeof body.id !== "string" || Object.keys(body).length !== 2)
          return { status: 400, error: "studio_invalid" };
        if (!(operation === "cancel" ? cancel : remove).run(body.id, owner).changes)
          return { status: 404, error: "studio_missing" };
        if (operation === "cancel" && worker?.id === body.id) worker.controller.abort();
        return { status: 200, ...view(owner) };
      }
      if (safety()?.aborted) return { status: 503, error: "feature_paused" };
      const creating = operation === "create";
      if (creating && unavailable.includes(body.capability))
        return { status: 503, error: "studio_provider_disabled" };
      if (creating && (
        body.capability !== report || typeof body.source !== "string" ||
        !Object.hasOwn(reportTypes, body.format) || !["fa", "en"].includes(body.lang) ||
        Object.keys(body).length !== 5
      )) return { status: 400, error: "studio_invalid" };
      if (!creating && (operation !== "retry" || typeof body.id !== "string" || Object.keys(body).length !== 2))
        return { status: 400, error: "studio_invalid" };
      if (!formats.length || (creating && !formats.includes(body.format)))
        return { status: 503, error: "studio_provider_disabled" };
      if (creating && !documents.get(owner, body.source))
        return { status: 404, error: "studio_missing" };
      const id = creating ? randomUUID() : body.id;
      const now = Date.now();
      const window = Math.floor(now / day);
      db.exec("BEGIN IMMEDIATE");
      try {
        const written = creating
          ? insert.run(id, owner, body.source, body.format, Number(body.lang === "fa"), now, provider.revision, owner)
          : retry.run(id, owner, maxAttempts, provider.revision);
        if (!written.changes) {
          db.exec("ROLLBACK");
          return { status: creating ? 409 : 404, error: creating ? "studio_limit" : "studio_missing" };
        }
        if (!charge.run(owner, window, dailyAttempts).changes) {
          db.exec("ROLLBACK");
          return { status: 429, error: "studio_limit" };
        }
        increment.run(id);
        db.prepare("DELETE FROM studio_usage WHERE window<?").run(window - 1);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      queueMicrotask(kick);
      return { status: 202, ...view(owner) };
    },
  };
}
