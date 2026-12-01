import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";
import { createModelRegistry, loadModelPolicy } from "../models.mjs";
import { economyModel } from "../nabeghe-catalog.mjs";
import { nabegheEndpoint, nabegheModel, openPaidModels, paidAgent, reviewedPricing } from "../paid-models.mjs";

const pricing = () => ({ currency: "IRR", inputRialsPerMillion: 10_000,
  outputRialsPerMillion: 20_000, expires: Date.now() + 86_400_000 });
const policy = () => ({
  dailyTokens: 100_000,
  dailySpendMicros: 0,
  catalog: { models: [{ key: nabegheModel, input: "text", available: true, contextWindow: 1000 }] },
  routes: [{
    id: "nabeghe", model: nabegheModel, cost: "paid", priority: 0, authentication: "api-key",
    languages: ["fa", "en"], tasks: ["chat"], maxOutputTokens: 100,
    pricing: pricing(),
    review: { accountScope: true, dataRetention: true, quota: true, effectiveToolPolicy: true,
      providerBaseUrl: nabegheEndpoint, runtimeFingerprint: "a".repeat(64), expires: Date.now() + 86_400_000 },
    verification: { authentication: true, eligibility: true, gatewayFallbacksDisabled: true,
      singleBoundedBillableCall: true, completeUsageMetering: true, uniformTokenRates: true },
  }],
});
const limits = { dailyRials: 30, monthlyRials: 50, userDailyRials: 17, userMonthlyRials: 40 };
const receipt = { input_tokens: 500, output_tokens: 50, total_tokens: 550 };

test("Nabeghe HTTP admission is manual, authenticated, metered and stoppable", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-paid-"));
  const db = openStore(dir), password = randomUUID(), token = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  const policyFile = join(dir, "models.json"), tokenFile = join(dir, "token");
  const candidate = policy();
  candidate.catalog.models.push({ ...candidate.catalog.models[0], key: economyModel });
  candidate.routes.push({ ...candidate.routes[0], id: "economy", model: economyModel });
  await writeFile(policyFile, JSON.stringify(candidate), { mode: 0o600 });
  await writeFile(tokenFile, token, { mode: 0o600 });
  assert.equal((await loadModelPolicy(policyFile)).routes[0].eligible, false);
  assert.equal((await loadModelPolicy(policyFile, { allowPaid: true, requirePlans: true })).routes[0].eligible, false);
  const requests = [];
  let mode = "respond", dispatched, disconnected;
  const openRun = new Promise((done) => { dispatched = done; });
  const closeRun = new Promise((done) => { disconnected = done; });
  const gateway = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    requests.push({ body, model: req.headers["x-openclaw-model"] });
    if (mode === "hold") {
      res.once("close", disconnected);
      dispatched();
      return;
    }
    const response = { model: "openclaw:" + paidAgent, status: "completed", usage: receipt,
      output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "پاسخ آزمایشی" }] }] };
    if (body.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end('event: response.output_text.delta\ndata: {"delta":"پاسخ آزمایشی"}\n\nevent: response.completed\ndata: ' +
        JSON.stringify({ response }) + "\n\n");
    } else res.end(JSON.stringify(response));
  }).listen(0, "127.0.0.1");
  await once(gateway, "listening");
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  const origin = "http://localhost:" + port;
  const app = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: dir,
      JARVIS_GATEWAY_CREATOR: "creator", JARVIS_GATEWAY_TOKEN_FILE: tokenFile,
      JARVIS_GATEWAY_PORT: String(gateway.address().port), JARVIS_MODEL_POLICY_FILE: policyFile,
      JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY: "1" },
  });
  const exited = once(app, "exit");
  t.after(async () => {
    app.kill();
    await exited;
    gateway.closeAllConnections();
    await new Promise((done) => gateway.close(done));
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([once(app.stdout, "data"), exited.then(() => assert.fail("Product exited"))]);
  const post = (path, body, headers) => fetch(origin + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  async function login(name) {
    const result = await post("/api/login", { name, password });
    assert.equal(result.status, 200);
    return { Cookie: result.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": (await result.json()).csrf };
  }
  const creator = await login("creator"), member = await login("member");
  const admin = (body, headers = creator) => post("/api/models", body, headers);
  const inspect = async () => (await fetch(origin + "/api/models", { headers: creator })).json();
  const chat = (options = {}) => post("/api/chat", { message: "سلام آزمایشی",
    routing: { strategy: "manual", routeId: "nabeghe" }, paidRequestId: randomUUID(), ...options }, creator);
  const initial = await inspect();
  assert.equal(initial.paid.state, "disabled");
  assert.equal(initial.economy.cumulativeLimitRials, 100_000);
  assert.equal(initial.economy.state, "disabled");
  assert.equal((await chat()).status, 503);
  const terms = (await inspect()).paid.terms;
  const approval = { operation: "paid_approve", terms, limits };
  assert.equal((await admin(approval, member)).status, 403);
  assert.equal((await admin(approval, { Cookie: creator.Cookie })).status, 403);
  assert.equal((await admin({ ...approval, terms: "stale" })).status, 400);
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await page.goto(origin + "/login?lang=fa");
    await page.locator("#auth [name=name]").fill("creator");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator('#product-navigation [data-action="admin"]').click();
    const panel = page.locator("#admin-models");
    await panel.getByRole("heading", { name: "مصرف و بودجهٔ نبغه" }).waitFor();
    await panel.getByText("در انتظار تأیید بودجهٔ سازنده", { exact: false }).waitFor();
    const form = panel.locator("#paid-budget");
    for (const [key, value] of Object.entries(limits)) await form.locator(`[name="${key}"]`).fill(String(value));
    await form.getByRole("button", { name: "تأیید بودجه و اجازهٔ مصرف پولی" }).click();
    await panel.getByText("تأییدشده برای انتخاب دستی", { exact: false }).waitFor();
    assert.match(await panel.textContent(), /ریال.*تومان/su);
    assert.equal((await inspect()).paid.state, "approved");
  } finally {
    await browser.close();
  }
  assert.equal((await chat({ routing: { strategy: "manual", routeId: "economy" } })).status, 503);
  assert.equal((await chat({ routing: { strategy: "manual", routeId: "economy" }, paidRequestId: undefined })).status, 503);
  assert.equal((await chat({ routing: { strategy: "balanced" }, paidRequestId: undefined })).status, 503);
  assert.equal((await chat({ routing: undefined, paidRequestId: undefined })).status, 503);
  assert.equal((await chat({ channel: "voice", paidRequestId: undefined })).status, 400);
  assert.equal((await chat({ paidRequestId: undefined })).status, 400);
  assert.equal(requests.length, 0);
  const paidRequestId = randomUUID();
  const accepted = await chat({ paidRequestId, stream: true, channel: "voice" });
  assert.equal(accepted.status, 200);
  assert.match(await accepted.text(), /پاسخ آزمایشی/u);
  assert.equal(requests[0].model, nabegheModel);
  assert.equal(requests[0].body.model, "openclaw:jarvis-paid");
  assert.equal(requests[0].body.tool_choice, "none");
  assert.equal(requests[0].body.max_output_tokens, 100);
  assert.equal((await chat({ paidRequestId })).status, 409);
  assert.equal((await chat()).status, 429);
  assert.equal((await inspect()).paid.canReserve, false);
  assert.deepEqual((await inspect()).paid.global.daily, { metered: 6_000_000, reserved: 0, tokens: 550, attempts: 1, unmetered: 0 });
  assert.equal(requests.length, 1);
  const report = await fetch(origin + "/api/admin/reports?period=day", { headers: creator });
  assert.equal(report.status, 200);
  assert.equal((await report.json()).paidAccounting.global.daily.metered, 6_000_000);
  assert.equal((await admin({ ...approval, limits: { ...limits, userDailyRials: 30 } })).status, 200);
  mode = "hold";
  const pending = chat();
  await openRun;
  assert.equal((await inspect()).paid.global.daily.reserved, 12_000_000);
  assert.equal((await admin({ operation: "paid_stop" }, member)).status, 403);
  assert.equal((await admin({ operation: "paid_stop" })).status, 200);
  assert.equal((await pending).status, 503);
  await closeRun;
  const held = await inspect();
  assert.equal(held.paid.state, "held");
  assert.equal(held.paid.global.daily.reserved, 12_000_000);
  assert.equal((await admin(approval)).status, 400);
  assert.equal((await chat()).status, 503);
  assert.equal(requests.length, 2);
});

test("UTC limits, overruns and request replay are durable across ledger reopening", () => {
  const db = new DatabaseSync(":memory:");
  const route = { ...policy().routes[0], eligible: true, pricing: pricing(), contextWindow: 1000, reviewExpires: Date.now() + 86_400_000 };
  const config = { dailyTokens: 100_000, dailySpendMicros: 0, routes: [route] };
  createModelRegistry(db, config);
  const paid = openPaidModels(db);
  const start = Date.UTC(2026, 0, 10), tomorrow = start + 86_400_000, nextMonth = Date.UTC(2026, 1, 1);
  const terms = paid.inspect(route, 1, start).terms;
  const small = { dailyRials: 15, monthlyRials: 18, userDailyRials: 15, userMonthlyRials: 18 };
  assert.equal(paid.approve(route, 1, terms, small, start), true);
  const id = randomUUID();
  assert.equal(paid.reserve(route, 2, id, "foreign", start), "paid_closed");
  assert.equal(paid.reserve(route, 1, id, "first", start), null);
  assert.equal(paid.finish({ route, id: "first" }, "completed", { input: 500, output: 50, total: 550 }), null);
  assert.equal(openPaidModels(db).reserve(route, 1, id, "replay", start), "paid_duplicate");
  assert.equal(paid.reserve(route, 1, randomUUID(), "today", start), "paid_budget");
  assert.equal(paid.reserve(route, 1, randomUUID(), "tomorrow", tomorrow), null);
  paid.finish({ route, id: "tomorrow" }, "completed", { input: 400, output: 50, total: 450 });
  assert.equal(paid.reserve(route, 1, randomUUID(), "monthly", tomorrow + 86_400_000), "paid_budget");
  assert.equal(paid.reserve(route, 1, randomUUID(), "next-month", nextMonth), null);
  assert.equal(paid.finish({ route, id: "next-month" }, "completed", { input: 1001, output: 1, total: 1002 }), "paid_metering");
  assert.equal(openPaidModels(db).inspect(route, 1, nextMonth).state, "held");
  assert.equal(openPaidModels(db).inspect(route, 1, nextMonth).global.monthly.metered, 10_030_000);
  db.close();
});

test("paid metadata requires bounded fresh rates and complete metering evidence", () => {
  const route = policy().routes[0];
  assert.ok(reviewedPricing(route, Date.now()));
  for (const flag of ["singleBoundedBillableCall", "completeUsageMetering", "uniformTokenRates", "gatewayFallbacksDisabled"]) {
    assert.equal(reviewedPricing({ ...route, verification: { ...route.verification, [flag]: false } }, Date.now()), null);
  }
  assert.equal(reviewedPricing({ ...route, model: "nabeghe/other" }, Date.now()), null);
  assert.equal(reviewedPricing({ ...route, pricing: { ...route.pricing, currency: "USD" } }, Date.now()), null);
  assert.equal(reviewedPricing(route, route.pricing.expires), null);
});
