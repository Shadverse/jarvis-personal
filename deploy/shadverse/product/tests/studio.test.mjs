import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { openStudio } from "../studio.mjs";

test("studio bounds attempts and does not publish canceled or invalid output", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1),(2);");
    const cancelled = [];
    let release;
    let calls = 0;
    const studio = openStudio(db, {
      get: (who, id) => who === 1 && id === "document" ? { name: "document.txt", payload: Buffer.from("synthetic") } : null,
      list: () => [],
    }, {
      write: ["docx"],
      run: async (_payload, signal) => {
        calls++;
        if (calls === 1) {
          return await new Promise((resolve) => {
            release = resolve;
            signal.addEventListener("abort", () => {
              cancelled.push(true);
              resolve({ error: "file_processor" });
            }, { once: true });
          });
        }
        return { content: Buffer.from("plain text is not a report").toString("base64") };
      },
    });
    const create = { operation: "create", capability: "document.report", source: "document", format: "docx", lang: "fa" };
    assert.equal(studio.change(2, create).status, 404);
    const first = studio.change(1, create).jobs[0].id;
    await setImmediate();
    assert.equal(studio.view(1).jobs.find(({ id }) => id === first).state, "running");
    assert.equal(studio.change(2, { operation: "cancel", id: first }).status, 404);
    assert.equal(studio.change(1, { operation: "cancel", id: first }).status, 200);
    release({ content: "YWJj" });
    await setImmediate();
    assert.equal(cancelled.length, 1);
    assert.equal(studio.artifact(1, first), undefined);
    const second = studio.change(1, create).jobs.find(({ id }) => id !== first).id;
    await setImmediate();
    assert.equal(studio.view(1).jobs.find(({ id }) => id === second).state, "failed");
    assert.equal(studio.change(1, { operation: "retry", id: second }).status, 202);
    await setImmediate();
    assert.equal(studio.change(1, { operation: "retry", id: second }).status, 404);
    assert.equal(studio.artifact(1, second), undefined);
    for (let index = 0; index < 7; index++) assert.equal(studio.change(1, create).status, 202);
    await setImmediate();
    assert.equal(studio.change(1, create).status, 429);
    assert.equal(studio.view(1).quota.used, 10);
    assert.equal(studio.view(1).quota.chargedMicros, 0);
    assert.equal(studio.view(2).jobs.length, 0);
  } finally {
    db.close();
  }
});

test("Studio pause cancels a running pinned report and queued work and blocks new admission", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1)");
  let registered;
  const gate = new AbortController();
  const started = new Promise((resolve) => { registered = resolve; });
  const source = { name: "local.txt", payload: Buffer.from("fixture content") };
  const studio = openStudio(db, { get: () => source, list: () => [] }, {
    write: ["pdf"],
    run: async (_body, signal) => new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ error: "canceled" }), { once: true });
      registered();
    }),
  }, () => gate.signal);
  const body = { operation: "create", capability: "document.report", source: "one", format: "pdf", lang: "en" };
  try {
    assert.equal(studio.change(1, body).status, 202);
    await started;
    assert.equal(studio.change(1, body).status, 202);
    gate.abort();
    studio.pause();
    await setImmediate();
    assert.deepEqual(studio.view(1).jobs.map(({ state }) => state), ["canceled", "canceled"]);
    assert.ok(studio.view(1).jobs.every(({ adapter, sha256 }) => adapter === "document-report@1" && !sha256));
    assert.equal(studio.change(1, body).error, "feature_paused");
  } finally {
    db.close();
  }
});

test("studio admits only reviewed, zero-cost adapters and keeps retries, quota and artifacts owner-bound", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1),(2);");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgZ2AAAAAZAAiR8LnLAAAAAElFTkSuQmCC", "base64");
  let calls = 0;
  const approvedFixture = {
    id: "fixture-image", revision: "synthetic-fixture@1", model: "fixture-generator",
    transport: "local", capability: "image.generate", formats: ["png"],
    retentionReviewed: true, noPaidFallbacks: true, authorized: true, commercialUseEligible: true,
    priceMicros: 0, licensing: "fixture only", expires: Date.now() + 360000, dailyAttempts: 3,
    async run({ prompt }) { calls++; return prompt === "synthetic frame" ? png : Buffer.from("invalid output"); },
    validate: () => true, // Studio's independent PNG guard still validates the bytes.
  };
  const rejected = [
    { ...approvedFixture, id: "unknown-cost", revision: "unknown@1", priceMicros: null },
    { ...approvedFixture, id: "no-license", revision: "no-license@1", commercialUseEligible: false },
    { ...approvedFixture, id: "expired", revision: "expired@1", expires: 1 },
    { ...approvedFixture, id: "bad-format", revision: "bad-format@1", formats: ["html"] },
  ];
  try {
    const studio = openStudio(db, { list: () => [] }, null, () => undefined, [approvedFixture, ...rejected]);
    const input = { operation: "create", capability: "image.generate", provider: approvedFixture.id,
      model: approvedFixture.model, format: "png", lang: "fa", prompt: "synthetic frame",
      requestId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" };
    assert.deepEqual(studio.view(1).registry.providers.map(({ id }) => id), [approvedFixture.id]);
    for (const { id } of rejected) assert.equal(studio.change(1, { ...input, provider: id }).status, 503);
    assert.equal(studio.change(1, { operation: "create", capability: "video.generate" }).status, 503);
    assert.equal(studio.change(1, { ...input, endpoint: "https://example.invalid" }).status, 400);
    const first = studio.change(1, input);
    assert.equal(first.status, 202);
    assert.equal(studio.change(1, input).status, 200);
    assert.equal(studio.change(1, { ...input, prompt: "different" }).status, 409);
    const id = first.jobs[0].id;
    await setImmediate();
    assert.equal(calls, 1);
    assert.deepEqual(studio.artifact(1, id).result, new Uint8Array(png));
    assert.equal(studio.artifact(2, id), undefined);
    const failing = studio.change(1, { ...input, requestId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", prompt: "invalid" });
    const failedId = failing.jobs.find((job) => job.id !== id).id;
    await setImmediate();
    assert.equal(studio.view(1).jobs.find((job) => job.id === failedId).error, "studio_output");
    assert.equal(studio.artifact(1, failedId), undefined);
    const retry = { operation: "retry", id: failedId, attempt: 1 };
    assert.equal(studio.change(2, retry).status, 404);
    assert.equal(studio.change(1, retry).status, 202);
    await setImmediate();
    assert.equal(studio.change(1, retry).status, 200);
    assert.equal(calls, 3);
    assert.equal(studio.change(1, { ...input, requestId: "cccccccc-cccc-cccc-cccc-cccccccccccc" }).status, 429);
    assert.equal(studio.view(1).quota.used, 3);
    assert.equal(studio.view(1).quota.chargedMicros, 0);
  } finally { db.close(); }
});

test("a document removed during generation cannot publish its report", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1);");
  let source = { name: "owned.txt", payload: Buffer.from("synthetic workspace source") };
  let release, started;
  const entered = new Promise((resolve) => { started = resolve; });
  const studio = openStudio(db, { get: () => source, list: () => [] }, {
    write: ["pdf"],
    async run() {
      started();
      return await new Promise((resolve) => { release = resolve; });
    },
  });
  try {
    const { jobs } = studio.change(1, { operation: "create", capability: "document.report", source: "owned", format: "pdf", lang: "fa" });
    await entered;
    source = null;
    release({ content: Buffer.from("%PDF-1.5\n%%EOF").toString("base64") });
    await setImmediate();
    const job = studio.view(1).jobs[0];
    assert.equal(job.state, "failed");
    assert.equal(job.error, "studio_source_removed");
    assert.equal(studio.artifact(1, jobs[0].id), undefined);
    assert.equal(studio.change(1, { operation: "retry", id: job.id, attempt: 1 }).error, "studio_source_removed");
  } finally { db.close(); }
});
