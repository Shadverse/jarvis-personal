import { createHash } from "node:crypto";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { privateStateDirectory } from "./auth.mjs";
import { businessCsv, csvLedger, exportRows, ledgerRows, sources } from "./business-data.mjs";

const unavailable = () => ({ error: "business_unavailable" });
const formats = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};
const writes = new Set(["create","entry","settle","widgets","project","kpi","save","schedule","cancel-schedule","import"]);
export function openBusiness(state, processor) {
  const worker = new Worker(new URL("./business-worker.mjs", import.meta.url), {
    workerData: { file: join(privateStateDirectory(state), "gate.sqlite") },
  });
  let sequence = 0, failed = false, ticking = false;
  const pending = new Map();
  worker.on("message", ({ request, result }) => {
    const complete = pending.get(request);
    pending.delete(request);
    complete?.(result);
  });
  function fail() {
    failed = true;
    for (const complete of pending.values()) complete(unavailable());
    pending.clear();
  }
  worker.on("error", fail);
  worker.on("exit", fail);
  worker.unref();
  function execute(owner, body) {
    if (failed || pending.size >= 24) return Promise.resolve(unavailable());
    return new Promise(resolve => {
      const request = ++sequence;
      pending.set(request, resolve);
      worker.postMessage({ request, owner, body });
    });
  }
  return {
    capabilities: { import: ["csv", ...(processor?.read.includes("xlsx") ? ["xlsx"] : [])],
      export: ["csv", ...["pdf","xlsx"].filter(kind => processor?.write.includes(kind))] },
    list: (owner) => execute(owner, { operation: "list" }),
    report: (owner, org, period, snapshot) => snapshot
      ? execute(owner, { operation:"history", org, id:snapshot })
      : execute(owner, { operation:"report", org, period }),
    async change(owner, body) {
      if (!body || !writes.has(body.operation)) return { error:"invalid" };
      if (body.operation !== "import") return execute(owner, body);
      if (body.authorized !== true || !sources.includes(body.source) || !["csv","xlsx"].includes(body.format) ||
          typeof body.content !== "string" || body.content.length > 360_000 ||
          !/^[A-Za-z0-9+/]+={0,2}$/u.test(body.content)) return { error:"invalid" };
      const bytes = Buffer.from(body.content,"base64");
      if (!bytes.length || bytes.toString("base64") !== body.content) return { error:"invalid" };
      let rows;
      if (body.format === "csv") {
        try { rows = csvLedger(bytes); } catch { return { error:"invalid" }; }
      } else {
        if (!processor?.read.includes("xlsx")) return { error:"file_processor" };
        const result = await processor.run({ operation:"extract", kind:"xlsx", content:body.content });
        if (result.error) return result;
        if (!result.truncated) rows = ledgerRows(result.tables ?? []);
      }
      if (!rows) return { error:"invalid" };
      return execute(owner, { operation:"import", org:body.org, source:body.source,
        digest:createHash("sha256").update(bytes).digest("hex"), rows });
    },
    async export(report, format) {
      if (!Object.hasOwn(formats,format)) return { error:"invalid" };
      if (format === "csv") return { bytes:Buffer.from(businessCsv(report)), mime:formats.csv };
      if (!processor?.write.includes(format)) return { error:"file_processor" };
      const rows = exportRows(report);
      const lines = (format === "pdf" ? rows.slice(0,14) : rows.slice(0,3)).map(row => row.join(" · "));
      const result = await processor.run({ operation:"generate", kind:format, title:report.organization.name,
        rtl:true, lines, tables:format === "xlsx" ? [{ rows }] : [] });
      return result.content ? { bytes:Buffer.from(result.content,"base64"), mime:formats[format] } :
        { error: result.error ?? "file_processor" };
    },
    async tick() {
      if (ticking) return;
      ticking = true;
      try { await execute(null,{ operation:"tick" }); }
      finally { ticking = false; }
    },
  };
}
