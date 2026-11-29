import { createHash, randomUUID } from "node:crypto";
import { admitStudioAdapter, artifactTypes, maxArtifactBytes, mediaFormats, report, reportAdapter, validatedStudioBytes } from "./studio-adapters.mjs";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const day = 86_400_000;
const dailyAttempts = 10;
const maxAttempts = 2;
const requestKey = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export function openStudio(db, documents, processor, safety = () => undefined, mediaAdapters = [], localMedia = null) {
  const documentAdapter = reportAdapter(processor);
  const entries = [documentAdapter, ...(localMedia?.adapters ?? []), ...mediaAdapters.map((adapter) => admitStudioAdapter(adapter))].filter(Boolean);
  const adapters = entries.filter(({ revision }) => entries.filter((entry) => entry.revision === revision).length === 1);
  const available = (adapter) => adapter && (adapter.expires === undefined || Date.now() < adapter.expires);
  const pinned = (job) => adapters.find((adapter) =>
    adapter.revision === job.adapter && adapter.id === job.provider && adapter.model === job.model &&
    adapter.capability === job.capability && adapter.formats.includes(job.format) && available(adapter));
  const publicProvider = ({ id, revision, model, capability, transport, priceMicros, licensing, dailyAttempts, commercialUseEligible, formats, input }) =>
    ({ id, revision, version: 1, model, capability, transport, priceMicros, licensing, dailyAttempts, commercialUseEligible, formats,
      input: input ?? (capability === report ? "document" : "prompt"), authorized: true });
  function catalog() {
    const admitted = adapters.filter(available);
    return {
      version: 1, policy: "free-first", maxArtifactBytes,
      providers: admitted.map(publicProvider),
      localCaptions: localMedia?.captions ?? false,
      capabilities: [...new Set([report, ...Object.keys(mediaFormats), ...admitted.map(({ capability }) => capability)])].map((id) => {
        const options = admitted.filter(({ capability }) => capability === id);
        return { id, state: options.length ? "available" : "provider_disabled",
          formats: [...new Set(options.flatMap(({ formats }) => formats))] };
      }),
    };
  }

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
    CREATE TABLE IF NOT EXISTS studio_adapter_usage (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, window INTEGER NOT NULL,
      adapter TEXT NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY (owner,window,adapter)
    );
  `);
  const columns = db.prepare("PRAGMA table_info(studio_jobs)").all().map(({ name }) => name);
  for (const [column, type] of Object.entries({
    adapter: "TEXT NOT NULL DEFAULT 'document-report@1'", sha256: "TEXT",
    capability: "TEXT NOT NULL DEFAULT 'document.report'", provider: "TEXT NOT NULL DEFAULT 'local-documents'",
    model: "TEXT NOT NULL DEFAULT 'document-worker'", prompt: "TEXT",
    request_id: "TEXT", edit: "TEXT", started: "INTEGER", finished: "INTEGER", error: "TEXT",
  })) {
    if (!columns.includes(column)) db.exec(`ALTER TABLE studio_jobs ADD COLUMN ${column} ${type}`);
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS studio_owner_request ON studio_jobs(owner,request_id) WHERE request_id IS NOT NULL;
    UPDATE studio_jobs SET state='failed',error='studio_interrupted' WHERE state='running';`);
  const rows = db.prepare(`SELECT id,format,created,state,attempts,adapter,sha256,capability,provider,model,prompt,
    started,finished,error,source AS sourceId,length(result) AS bytes FROM studio_jobs WHERE owner=? ORDER BY created DESC,id`);
  const byRequest = db.prepare(`SELECT * FROM studio_jobs WHERE owner=? AND request_id=?`);
  const get = db.prepare("SELECT * FROM studio_jobs WHERE owner=? AND id=?");
  const next = db.prepare("SELECT id,owner,source,format,rtl,adapter,capability,provider,model,prompt,edit FROM studio_jobs WHERE state='queued' ORDER BY created,id LIMIT 1");
  const start = db.prepare("UPDATE studio_jobs SET state='running',started=? WHERE id=? AND state='queued'");
  const finish = db.prepare("UPDATE studio_jobs SET state=?,result=?,sha256=?,error=?,finished=? WHERE id=? AND state='running'");
  const retry = db.prepare(`UPDATE studio_jobs SET state='queued',started=NULL,finished=NULL,error=NULL WHERE id=? AND owner=? AND state='failed' AND attempts=?
      AND (SELECT count(*) FROM studio_jobs WHERE state IN ('queued','running')) < 24`);
  const charge = db.prepare(`INSERT INTO studio_usage VALUES (?,?,1)
    ON CONFLICT (owner,window) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`);
  const adapterCharge = db.prepare(`INSERT INTO studio_adapter_usage VALUES (?,?,?,1)
    ON CONFLICT (owner,window,adapter) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`);
  const usage = db.prepare("SELECT attempts FROM studio_usage WHERE owner=? AND window=?");
  const adapterUsage = db.prepare("SELECT adapter,attempts FROM studio_adapter_usage WHERE owner=? AND window=?");
  const increment = db.prepare("UPDATE studio_jobs SET attempts=attempts+1 WHERE id=?");
  const insert = db.prepare(`INSERT INTO studio_jobs
    (id,owner,source,format,rtl,created,state,attempts,adapter,capability,provider,model,prompt,request_id,edit)
    SELECT ?,?,?,?,?,?,'queued',0,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM studio_jobs WHERE owner=?) < 12
      AND (SELECT count(*) FROM studio_jobs WHERE state IN ('queued','running')) < 24`);
  const cancel = db.prepare("UPDATE studio_jobs SET state='canceled',finished=? WHERE id=? AND owner=? AND state IN ('queued','running')");
  const remove = db.prepare("DELETE FROM studio_jobs WHERE id=? AND owner=? AND state IN ('canceled','failed','completed')");
  const pauseJobs = db.prepare("UPDATE studio_jobs SET state='canceled',finished=? WHERE state IN ('queued','running')");
  const artifact = db.prepare("SELECT format,result,sha256 FROM studio_jobs WHERE owner=? AND id=? AND state='completed'");
  let worker = null;

  async function drain() {
    if (worker || safety()?.aborted) return;
    const job = next.get();
    if (!job || !start.run(Date.now(), job.id).changes) return;
    const controller = new AbortController();
    const running = worker = { id: job.id, controller, processedSeconds: null };
    let bytes = null, error = null;
    try {
      const adapter = pinned(job);
      const source = job.source ? documents.get(job.owner, job.source) : null;
      const edit = job.edit && JSON.parse(job.edit);
      const secondary = edit?.secondSource ? documents.get(job.owner, edit.secondSource) : null;
      if (!adapter) error = "studio_provider_disabled";
      else if ((job.source && !source) || (edit && source.projectId !== edit.projectId) ||
          (edit?.secondSource && (!secondary || source.projectId !== secondary.projectId))) error = "studio_source_removed";
      else {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18_000), safety()].filter(Boolean));
        const output = await adapter.run({ source, format: job.format, rtl: Boolean(job.rtl), prompt: job.prompt,
          settings: edit?.settings, secondary, capability: job.capability,
          progress(seconds) { running.processedSeconds = Math.max(running.processedSeconds ?? 0, seconds); },
        }, signal);
        if (signal.aborted) error = "studio_interrupted";
        else if (!available(adapter)) error = "studio_provider_disabled";
        else {
          const current = source && documents.get(job.owner, job.source);
          const other = secondary && documents.get(job.owner, edit.secondSource);
          if ((source && (!current || (edit && current.projectId !== source.projectId))) ||
              (secondary && (!other || other.projectId !== source.projectId))) error = "studio_source_removed";
          else bytes = validatedStudioBytes(adapter, job.format, output);
          if (!bytes && !error) error = "studio_output";
        }
      }
    } catch {
      error = "studio_failed";
    } finally {
      try {
        finish.run(bytes ? "completed" : "failed", bytes, bytes ? digest(bytes) : null, error, Date.now(), job.id);
      } finally {
        worker = null;
        queueMicrotask(kick);
      }
    }
  }
  function kick() {
    void drain().catch(() => console.error("Studio queue processing failed."));
  }
  function view(owner) {
    const window = Math.floor(Date.now() / day);
    const sources = documents.list(owner);
    const sourceNames = new Map(sources.map(({ id, name }) => [id, name]));
    const jobs = rows.all(owner).map(({ sourceId, ...job }) => ({
      ...job, sourceName: sourceNames.get(sourceId) ?? null,
      processedSeconds: worker?.id === job.id ? worker.processedSeconds : null,
    }));
    return {
      registry: catalog(), jobs, sources,
      quota: { dailyAttempts, used: usage.get(owner, window)?.attempts ?? 0, chargedMicros: 0,
        byAdapter: adapterUsage.all(owner, window) },
    };
  }
  if (safety()?.aborted) pauseJobs.run(Date.now());
  kick();
  return {
    view,
    pause() {
      pauseJobs.run(Date.now());
      worker?.controller.abort();
    },
    artifact(owner, id) {
      const value = artifact.get(owner, id);
      if (!value?.result || !Object.hasOwn(artifactTypes, value.format)) return;
      const sha256 = digest(value.result);
      return value.sha256 && value.sha256 !== sha256 ? null : { ...value, sha256 };
    },
    change(owner, body) {
      const operation = body?.operation;
      if (operation === "cancel" || operation === "delete") {
        if (typeof body.id !== "string" || Object.keys(body).length !== 2)
          return { status: 400, error: "studio_invalid" };
        const changed = operation === "cancel" ? cancel.run(Date.now(), body.id, owner) : remove.run(body.id, owner);
        if (!changed.changes) return { status: 404, error: "studio_missing" };
        if (operation === "cancel" && worker?.id === body.id) worker.controller.abort();
        return { status: 200, ...view(owner) };
      }
      if (safety()?.aborted) return { status: 503, error: "feature_paused" };
      const creating = operation === "create";
      let job, adapter;
      if (creating) {
        const document = body.capability === report;
        const asset = adapters.find((entry) => entry.input === "asset" && entry.capability === body.capability);
        if (!document && !asset && !Object.hasOwn(mediaFormats, body.capability)) return { status: 400, error: "studio_invalid" };
        if (!document && !adapters.some((entry) => entry.capability === body.capability && available(entry)))
          return { status: 503, error: "studio_provider_disabled" };
        const allowed = ["operation", "capability", "format", "lang", "requestId",
          ...(document ? ["source"] : asset ? ["source", "secondSource", "settings"] : ["prompt", "provider", "model"])];
        if (Object.keys(body).some((name) => !allowed.includes(name)) || !["fa", "en"].includes(body.lang) ||
            (body.requestId !== undefined && (typeof body.requestId !== "string" || !requestKey.test(body.requestId))) ||
            typeof body.format !== "string" || ((document || asset) && typeof body.source !== "string"))
          return { status: 400, error: "studio_invalid" };
        adapter = document ? adapters.find((entry) => entry.capability === report) : asset ?? adapters.find((entry) => entry.capability === body.capability && entry.id === body.provider && entry.model === body.model);
        if (!available(adapter) || !adapter.formats.includes(body.format))
          return { status: 503, error: "studio_provider_disabled" };
        const prompt = document || asset ? null : typeof body.prompt === "string" ? body.prompt.trim() : "";
        if (!document && !asset && (!prompt || prompt.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(prompt)))
          return { status: 400, error: "studio_invalid" };
        const source = document || asset ? body.source : "";
        let edit = null;
        if (asset) {
          const settings = asset.settings(body.settings);
          const secondSource = body.secondSource ?? null;
          if (!settings || Boolean(secondSource) !== (settings.compose === true) ||
              (secondSource !== null && (typeof secondSource !== "string" || !secondSource || secondSource === source)))
            return { status: 400, error: "studio_invalid" };
          const input = documents.get(owner, source);
          const second = secondSource && documents.get(owner, secondSource);
          if (!input || (secondSource && (!second || second.projectId !== input.projectId)))
            return { status: 404, error: "studio_missing" };
          if (!asset.accepts(input) || (second && !asset.accepts(second)))
            return { status: 400, error: "studio_invalid" };
          edit = JSON.stringify({ settings, secondSource, projectId: input.projectId });
        }
        const rtl = Number(body.lang === "fa");
        if (body.requestId) {
          const same = byRequest.get(owner, body.requestId);
          if (same) {
            const matches = same.source === source && same.edit === edit && same.format === body.format && same.prompt === prompt &&
              same.rtl === rtl && same.capability === adapter.capability && same.adapter === adapter.revision &&
              same.provider === adapter.id && same.model === adapter.model;
            return matches ? { status: 200, ...view(owner) } : { status: 409, error: "studio_conflict" };
          }
        }
        if (document && !documents.get(owner, source)) return { status: 404, error: "studio_missing" };
        job = { id: randomUUID(), source, format: body.format, rtl, prompt, edit };
      } else {
        if (operation !== "retry" || typeof body.id !== "string" ||
            Object.keys(body).some((name) => !["operation", "id", "attempt"].includes(name)) ||
            (body.attempt !== undefined && (!Number.isSafeInteger(body.attempt) || body.attempt < 1)))
          return { status: 400, error: "studio_invalid" };
        job = get.get(owner, body.id);
        if (!job) return { status: 404, error: "studio_missing" };
        if (body.attempt !== undefined && body.attempt < job.attempts) return { status: 200, ...view(owner) };
        if (job.state !== "failed" || job.attempts >= maxAttempts || (body.attempt !== undefined && body.attempt !== job.attempts))
          return { status: 404, error: "studio_missing" };
        adapter = pinned(job);
        if (!adapter) return { status: 503, error: "studio_provider_disabled" };
        if (job.source && !documents.get(owner, job.source)) return { status: 404, error: "studio_source_removed" };
      }
      const now = Date.now();
      const window = Math.floor(now / day);
      db.exec("BEGIN IMMEDIATE");
      try {
        const written = creating
          ? insert.run(job.id, owner, job.source, job.format, job.rtl, now, adapter.revision,
              adapter.capability, adapter.id, adapter.model, job.prompt, body.requestId ?? null, job.edit, owner)
          : retry.run(job.id, owner, job.attempts);
        if (!written.changes) {
          db.exec("ROLLBACK");
          return { status: creating ? 409 : 404, error: creating ? "studio_limit" : "studio_missing" };
        }
        if (!charge.run(owner, window, dailyAttempts).changes ||
            !adapterCharge.run(owner, window, adapter.revision, adapter.dailyAttempts).changes) {
          db.exec("ROLLBACK");
          return { status: 429, error: "studio_limit" };
        }
        increment.run(job.id);
        db.prepare("DELETE FROM studio_usage WHERE window<?").run(window - 1);
        db.prepare("DELETE FROM studio_adapter_usage WHERE window<?").run(window - 1);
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
