import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { economyModel, inspectNabegheCatalog } from "../nabeghe-catalog.mjs";
import { openEconomyLedger } from "../nabeghe-economy-ledger.mjs";

const model = "example/text", tariff = "a".repeat(64);
const ceiling = (request, maximumRials) => ({ request, maximumRials, owner: 1, eligibleModels: [model], tariff });
const receipt = (id, chargedRials, changes) => ({ providerRequestId: id, chargedRials, model, tariff, ...changes });

test("authenticated catalog maps prices without authorizing the alias", async () => {
  const credential = "sk-nabegheapi-synthetic-key";
  const report = await inspectNabegheCatalog(credential, [model, "example/missing"], async (url, options) => {
    assert.equal(url, "https://nabegheapi.ir/v1/models");
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, "Bearer " + credential);
    assert.equal(options.redirect, "error");
    return Response.json({ data: [
      { id: economyModel, pricing_rial_per_mtok: 100, credential },
      { id: model, pricing_rial_per_mtok: { output: 100, input: 0.125 } },
    ] });
  });
  assert.equal(report.dispatchEnabled, false);
  assert.deepEqual(report.listed, [
    { id: economyModel, present: true, pricing_rial_per_mtok: 100 },
    { id: model, present: true, pricing_rial_per_mtok: { input: 0.125, output: 100 } },
    { id: "example/missing", present: false, pricing_rial_per_mtok: null },
  ]);
  assert.ok(!JSON.stringify(report).includes(credential));
  await assert.rejects(inspectNabegheCatalog(credential, [], async () => new Response("", { status: 401 })), /HTTP 401/u);
});

test("lifetime cap and receipt reconciliation survive calendar changes and reopen", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-economy-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "ledger.sqlite");
  let db = new DatabaseSync(file);
  let ledger = openEconomyLedger(db);
  const first = randomUUID();
  assert.equal(ledger.reserve(ceiling(first, 80_000), Date.UTC(2026, 11, 1)), null);
  const competing = new DatabaseSync(file);
  assert.equal(openEconomyLedger(competing).reserve(ceiling(randomUUID(), 1)), "paid_closed");
  competing.close();
  assert.equal(ledger.reconcile(first, receipt("first", 60_000)), null);
  assert.equal(ledger.reserve(ceiling(first, 1)), "paid_duplicate");
  db.close();
  db = new DatabaseSync(file);
  ledger = openEconomyLedger(db);
  const next = randomUUID();
  assert.equal(ledger.reserve(ceiling(next, 40_001), Date.UTC(2027, 0, 1)), "paid_budget");
  assert.equal(ledger.reserve(ceiling(next, 40_000), Date.UTC(2027, 0, 1)), null);
  assert.equal(ledger.reconcile(next, receipt("second", 40_000)), null);
  assert.equal(ledger.reconcile(next, receipt("second", 100)), "paid_duplicate");
  assert.equal(ledger.inspect().chargedRials, 100_000);
  assert.equal(ledger.inspect().availableRials, 0);
  assert.equal(ledger.reserve(ceiling(randomUUID(), 1), Date.UTC(2028, 0, 1)), "paid_budget");
  db.close();
});

test("routing, tariff, overrun and missing or duplicate receipts close admission", () => {
  for (const bad of [null, receipt("same", 1), receipt("different", 1, { model: "example/rogue" }),
    receipt("different", 1, { tariff: "b".repeat(64) }), receipt("overrun", 200_000)]) {
    const db = new DatabaseSync(":memory:"), ledger = openEconomyLedger(db);
    const first = randomUUID(), next = randomUUID();
    assert.equal(ledger.reserve(ceiling(first, 10)), null);
    assert.equal(ledger.reconcile(first, receipt("same", 1)), null);
    assert.equal(ledger.reserve(ceiling(next, 10)), null);
    assert.equal(ledger.reconcile(next, bad), "paid_metering");
    assert.equal(ledger.inspect().heldRials, 10);
    assert.equal(ledger.reserve(ceiling(randomUUID(), 1)), "paid_closed");
    if (bad?.providerRequestId === "overrun") assert.equal(ledger.inspect().chargedRials, 200_001);
    db.close();
  }
});
