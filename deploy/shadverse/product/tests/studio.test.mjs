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
