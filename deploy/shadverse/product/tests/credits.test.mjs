import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Worker } from "node:worker_threads";
import { addUser, openStore } from "../auth.mjs";
import { openCredits } from "../credits.mjs";

test("simulated funding, concurrent caps, replay, uncertain usage, refunds and spending stop", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-credits-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = openStore(dir);
  t.after(() => db.close());
  await addUser(db, "first", "synthetic password long enough", "creator");
  await addUser(db, "second", "synthetic password long enough", "creator");
  const [owner, other] = db.prepare("SELECT id FROM users ORDER BY id").all().map(({ id }) => id);
  const settings = { simulation: true, userDaily: 100, globalDaily: 125 };
  const credits = openCredits(db, settings);
  assert.throws(() => openCredits(db).fund(owner, "receipt", 100), /disabled/);
  credits.fund(owner, "receipt", 100);
  credits.fund(owner, "receipt", 100);
  credits.fund(other, "otherReceipt", 100);
  assert.throws(() => credits.fund(other, "receipt", 100), /conflict/);
  assert.throws(() => credits.reserve(owner, "early", 80), /paused/);
  credits.setPaused(false);
  const workerCode = `
    const { parentPort, workerData: d } = require("node:worker_threads");
    (async () => {
      const db = (await import(d.auth)).openStore(d.dir);
      const credits = (await import(d.credits)).openCredits(db, d.settings);
      try {
        parentPort.postMessage({ ref: d.ref, state: credits.reserve(d.owner, d.ref, 80).state });
      } catch (error) {
        parentPort.postMessage({ ref: d.ref, error: error.message });
      } finally { db.close(); }
    })().catch((error) => { throw error; });
  `;
  const race = await Promise.all(["raceA", "raceB"].map(async (ref) => {
    const worker = new Worker(workerCode, { eval: true, workerData: { ref, dir, owner, settings,
      auth: new URL("../auth.mjs", import.meta.url).href, credits: new URL("../credits.mjs", import.meta.url).href } });
    const [update] = await once(worker, "message");
    return update;
  }));
  const [winner] = race.filter(({ state }) => state === "held");
  assert.equal(race.filter(({ state }) => state === "held").length, 1);
  assert.equal(race.find(({ error }) => error)?.error, "insufficient credit");
  assert.deepEqual(credits.reserve(owner, winner.ref, 80), { state: "held", created: false });
  assert.throws(() => credits.reserve(other, "overGlobal", 46), /spending limit/);
  assert.throws(() => credits.reconcile(other, winner.ref, "rejected"), /unavailable/);
  credits.reconcile(owner, winner.ref, "uncertain");
  assert.equal(credits.view(0, Date.now() + 50).heldMicros, 80);
  assert.throws(() => credits.reconcile(owner, winner.ref, "settled", 81), /exceeds hold/);
  credits.reconcile(owner, winner.ref, "settled", 40);
  credits.reconcile(owner, winner.ref, "settled", 40);
  credits.refund(owner, winner.ref, "refund", 20);
  credits.refund(owner, winner.ref, "refund", 20);
  assert.throws(() => credits.refund(owner, winner.ref, "tooMuch", 21), /exceeds/);
  assert.throws(() => credits.reserve(owner, "overOwner", 61), /spending limit/);
  credits.reserve(owner, "reject", 60);
  credits.setPaused(true);
  credits.reconcile(owner, "reject", "rejected");
  assert.throws(() => openCredits(db, settings).reserve(owner, "after", 1), /paused/);
  assert.deepEqual(credits.view(0, Date.now() + 50), {
    mode: "simulation", currency: "USD", paidDispatch: "disabled", balanceMicros: 180,
    fundedAccounts: 2, heldMicros: 0, fundingMicros: 200, usageMicros: 40, refundMicros: 20,
  });
});
