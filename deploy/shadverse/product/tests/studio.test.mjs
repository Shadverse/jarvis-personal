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
