import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { addUser, invite, openStore } from "../auth.mjs";
import { openCreatorNabegheChat, nabegheChatRoute } from "../nabeghe-chat.mjs";
import { openNabegheWebSmoke } from "../nabeghe-web-smoke.mjs";

const model = "qwen/qwen3.7-flash";
const credential = "sk-nabegheapi-synthetic-key";
const pricing = { input: 100, output: 200 };
const usage = { prompt_tokens: 26, completion_tokens: 8, total_tokens: 34 };
const answer = "پاسخ آزمایشی به فارسی";
const response = (id, billed = "12.5", routed = model) => ({
  id: "completion-" + id, model: routed, usage,
  _nabeghe: { request_id: id, upstream: { model: routed }, cost_rial: billed },
  choices: [{ message: { role: "assistant", content: answer } }],
});

async function setup(t) {
  const state = await mkdtemp(join(tmpdir(), "jarvis-nabeghe-chat-"));
  const db = openStore(state), password = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  const owner = db.prepare("SELECT id FROM users WHERE name='creator'").get().id;
  openNabegheWebSmoke(db, state);
  db.prepare("INSERT INTO model_nabeghe_web_smoke VALUES (1,?,?,100000,?)").run(owner, Date.now(),
    JSON.stringify({ outcome: "response_received", responseModel: model, providerRequestId: "completion-smoke", usage }));
  t.after(() => { db.close(); return rm(state, { recursive: true, force: true }); });
  const put = async (name, value) => {
    const file = join(state, name);
    await writeFile(file, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
    return file;
  };
  const keyFile = await put("provider.key", credential);
  const previousReceiptFile = await put("previous.json", response("smoke", "3.25"));
  const config = {
    keyFile, previousReceiptFile, model, pricing_rial_per_mtok: pricing,
    receiptFields: { requestId: "request_id", model: "upstream.model", chargeRial: "cost_rial" },
    allPreviousChargesRial: "11.5", providerHardCapRial: "50",
    providerEnforcesCumulativeHardCap: true, dedicatedCredential: true, autoRechargeDisabled: true,
    providerPinnedModelNoFallbackOrRetry: true, expiresAt: Date.now() + 60_000,
  };
  return { state, db, owner, password, put, config };
}

test("fixed-model Creator chat rejects missing evidence, rate drift, replays and uncertain billing", async (t) => {
  const { db, owner, state, config, put } = await setup(t);
  let charge = "12.5", receiptId = "r1", currentTariff = pricing, dispatches = 0;
  let providerModel = model;
  const catalog = async () => ({ listed: [{ id: model, present: true, pricing_rial_per_mtok: currentTariff }] });
  const send = async () => { dispatches++; return { status: 200, result: response(receiptId, charge, providerModel) }; };
  const open = () => openCreatorNabegheChat(db, state, { catalog, send });
  const run = (store, id = randomUUID(), identity = owner) => store.run(identity, id,
    [{ role: "user", content: "سلام" }], () => true, new AbortController().signal, randomUUID());

  assert.equal((await open()).choice(owner), null);
  await put("nabeghe-chat.json", { ...config, model: "nabeghe/cheap" });
  assert.equal((await open()).choice(owner), null);
  await put("nabeghe-chat.json", { ...config, allPreviousChargesRial: "1" });
  assert.equal((await open()).choice(owner), null);
  await put("nabeghe-chat.json", { ...config, providerHardCapRial: "100000" });
  assert.equal((await open()).choice(owner), null);
  await put("nabeghe-chat.json", config);
  let api = await open();
  assert.equal(api.choice(owner).model, model);
  assert.equal((await run(api, randomUUID(), owner + 1)).error, "paid_closed");
  currentTariff = { ...pricing, output: 201 };
  assert.equal((await run(api)).error, "paid_closed");
  assert.equal(dispatches, 0);
  assert.equal(api.choice(owner), null);
  currentTariff = pricing;
  api = await open();
  const id = randomUUID();
  assert.equal((await run(api, id)).reply, answer);
  assert.equal(api.inspect(owner).remainingRial, 37.5);
  assert.equal((await run(api, id)).error, "paid_duplicate");
  assert.equal(dispatches, 1);
  receiptId = "r2";
  providerModel = "other/unapproved";
  charge = "99";
  assert.equal((await run(api)).error, "paid_metering");
  assert.equal(api.inspect(owner).last.evidence.chargeRial, 99);
  assert.equal(api.inspect(owner).heldRial, 37.5);
  api = await open();
  assert.equal(api.choice(owner), null);
  assert.equal((await run(api)).error, "paid_closed");
  assert.equal(dispatches, 2);
});

test("local allocation survives failure, restart, key rotation and emergency stop without billing evidence", async (t) => {
  const { db, owner, state, config, put } = await setup(t);
  const localConfig = { keyFile: config.keyFile, priorAllocationRial: 10_000, requestAllocationRial: 30_000 };
  await put("nabeghe-chat-local.json", localConfig);
  const rotated = "sk-nabegheapi-new-secret-key";
  const request = [];
  let fail = true;
  const open = () => openCreatorNabegheChat(db, state, {
    catalog: async () => assert.fail("Local activation read the catalog"),
    send: async (key, selected) => {
      request.push({ key, selected });
      if (fail) throw Error("Provider disconnected");
      const { _nabeghe, ...body } = response("reported");
      return { status: 200, result: body };
    },
  });
  const call = (api, id = randomUUID(), identity = owner) => api.run(identity, id,
    [{ role: "user", content: "سلام" }], () => true, new AbortController().signal, randomUUID());
  let api = await open();
  assert.equal(api.choice(owner).model, "nabeghe/cheap");
  assert.equal((await call(api, randomUUID(), owner + 1)).error, "paid_closed");
  const failedId = randomUUID();
  assert.equal((await call(api, failedId)).error, "gateway");
  assert.equal((await call(api, failedId)).error, "paid_duplicate");
  assert.equal(api.inspect(owner).remainingRial, 60_000);

  await put("provider.key", rotated);
  await put("nabeghe-chat-local.json", { ...localConfig, requestAllocationRial: 1 });
  assert.equal((await open()).choice(owner), null, "an edited allocation does not reopen budget");
  await put("nabeghe-chat-local.json", localConfig);
  api = await open();
  fail = false;
  assert.equal((await call(api)).reply, answer);
  assert.deepEqual(request, [{ key: credential, selected: "nabeghe/cheap" }, { key: rotated, selected: "nabeghe/cheap" }]);
  assert.equal(api.inspect(owner).allocatedRial, 60_000);
  assert.equal(api.inspect(owner).actualNewChargesRial, null);
  assert.equal(api.inspect(owner).last.evidence.actualChargeRial, null);
  assert.equal(api.stop(owner), true);
  assert.equal((await open()).choice(owner), null);
  assert.equal(request.length, 2);
});

test("Creator main chat uses only manually selected economy alias with local budget and private history", { timeout: 35_000 }, async (t) => {
  const { state, db, password, put, config } = await setup(t);
  await put("nabeghe-chat-local.json", { keyFile: config.keyFile, priorAllocationRial: 10_000,
    requestAllocationRial: 22_500 });
  await rm(config.previousReceiptFile);
  const gatewayFile = await put("gateway", randomUUID());
  const modelPolicy = await put("policy", { dailyTokens: 10_000, dailySpendMicros: 0, routes: [], catalog: { models: [] } });
  const requests = [];
  const fixture = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks)), auth: req.headers.authorization });
    res.setHeader("Content-Type", "application/json");
    const { _nabeghe, ...body } = response("chat-" + requests.length);
    res.end(JSON.stringify(body));
  }).listen(0, "127.0.0.1");
  await once(fixture, "listening");
  const fixturePort = fixture.address().port;
  const preload = await put("upstream.mjs", `
    import https from "node:https";
    import { request } from "node:http";
    import { syncBuiltinESMExports } from "node:module";
    const original = globalThis.fetch;
    globalThis.fetch = (url, opts) => url === "https://nabegheapi.ir/v1/models"
      ? Promise.reject(Error("Local activation must not call the catalog")) : original(url, opts);
    https.request = (url, opts, callback) => {
      if (url !== "https://nabegheapi.ir/v1/chat/completions" || opts.agent !== false)
        throw Error("Unexpected external request");
      return request("http://127.0.0.1:${fixturePort}/v1/chat/completions", opts, callback);
    };
    syncBuiltinESMExports();
  `);
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((done) => reserve.close(done));
  const origin = "http://localhost:" + port;
  const app = spawn(process.execPath, ["--import", preload, new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state,
      JARVIS_GATEWAY_CREATOR: "creator", JARVIS_GATEWAY_TOKEN_FILE: gatewayFile,
      JARVIS_GATEWAY_PORT: String(fixturePort), JARVIS_MODEL_POLICY_FILE: modelPolicy },
  });
  const exited = once(app, "exit");
  app.stderr.on("data", (chunk) => t.diagnostic(chunk.toString()));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  t.after(async () => {
    await browser.close();
    app.kill();
    await exited;
    fixture.closeAllConnections();
    await new Promise((done) => fixture.close(done));
  });
  await Promise.race([once(app.stdout, "data"), exited.then(() => assert.fail("Product exited"))]);
  const post = (path, body, headers = {}) => fetch(origin + path, { method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  async function login(name) {
    const result = await post("/api/login", { name, password });
    assert.equal(result.status, 200);
    return { Cookie: result.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": (await result.json()).csrf };
  }

  const creator = await login("creator"), member = await login("member");
  const routing = { strategy: "manual", routeId: nabegheChatRoute };
  const sample = { message: "درود", routing, paidRequestId: randomUUID() };
  assert.equal((await post("/api/chat", sample, member)).status, 403);
  assert.equal((await post("/api/chat", sample, { Cookie: creator.Cookie })).status, 403);
  assert.equal((await post("/api/chat", { message: sample.message, routing }, creator)).status, 400);
  assert.equal((await post("/api/chat", { message: "بدون انتخاب مدل" }, creator)).status, 503);
  assert.equal((await post("/api/guardian", { operation: "pause", target: "voice" }, creator)).status, 200);
  assert.equal((await post("/api/chat", { ...sample, channel: "voice" }, creator)).status, 503);
  assert.equal((await post("/api/guardian", { operation: "resume", target: "voice" }, creator)).status, 200);
  assert.equal(requests.length, 0);

  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.addInitScript((transcript) => {
    const track = { stop() {} };
    navigator.mediaDevices.getUserMedia = async () => ({ getAudioTracks: () => [track], getTracks: () => [track] });
    window.SpeechRecognition = class {
      processLocally = false;
      static async available() { return "available"; }
      start() {
        queueMicrotask(() => this.onresult?.({ results: [Object.assign([{ transcript }], { isFinal: true })] }));
      }
      abort() {}
    };
  }, sample.message);
  await page.goto(origin + "/login?lang=fa");
  await page.locator("#auth [name=name]").fill("creator");
  await page.locator("#auth [name=password]").fill(password);
  await page.locator("#auth [type=submit]").click();
  await page.locator('[data-action="routing-load"]').click();
  await page.locator("#routing-mode").selectOption("manual");
  await page.locator("#routing-route").selectOption(nabegheChatRoute);
  const mic = page.locator('[data-action="voice-device-turn"]');
  page.once("dialog", (dialog) => dialog.dismiss());
  await mic.click();
  await page.getByText(/ارسال پولی تأیید نشد/u).waitFor();
  assert.equal(requests.length, 0);
  page.once("dialog", (dialog) => dialog.accept());
  await mic.click();
  await page.locator("#voice-reply").filter({ hasText: answer }).waitFor();
  assert.equal(requests.length, 1);
  assert.equal((await post("/api/chat", { ...sample, message: "ادامه بده" }, creator)).status, 200);
  assert.equal((await post("/api/chat", sample, creator)).status, 409);

  const add = await post("/api/memory", { operation: "add", text: "یادداشت خصوصی منتخب" }, creator);
  assert.equal(add.status, 200);
  const note = (await add.json()).notes[0];
  const withMemory = { ...sample, paidRequestId: randomUUID(), memory: { id: note.id, updated: note.updated, projectId: null } };
  assert.equal((await post("/api/chat", withMemory, creator)).status, 200);
  assert.equal((await post("/api/chat", { ...sample, paidRequestId: randomUUID(), message: "پایان" }, creator)).status, 200);
  assert.equal(requests.length, 4);
  for (const call of requests) {
    assert.equal(call.path, "/v1/chat/completions");
    assert.equal(call.auth, "Bearer " + credential);
    assert.deepEqual(Object.keys(call.body), ["model", "messages", "max_tokens", "n", "stream"]);
    assert.equal(call.body.model, "nabeghe/cheap");
    assert.equal(call.body.max_tokens, 100);
  }
  assert.equal(requests[1].body.messages[1].content, sample.message);
  assert.match(requests[2].body.messages[1].content, /یادداشت خصوصی منتخب/u);
  assert.ok(!JSON.stringify(requests[3].body.messages).includes("یادداشت خصوصی منتخب"));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM conversation_turns").get().n, 4);
  const reports = await (await fetch(origin + "/api/models", { headers: creator })).json();
  assert.equal(reports.creatorPaidChat.allocatedRial, 90_000);
  assert.equal(reports.creatorPaidChat.actualNewChargesRial, null);
  assert.equal(reports.creatorPaidChat.remainingRial, 0);
  assert.equal(reports.creatorPaidChat.last.evidence.responseModel, model);
  assert.equal(reports.creatorPaidRoute, null);
  assert.ok(!JSON.stringify(reports).includes(credential));
  assert.equal((await post("/api/models", { operation: "paid_stop" }, creator)).status, 200);
  assert.equal(db.prepare("SELECT stopped FROM model_nabeghe_chat_budget").get().stopped, 1);
  assert.equal((await post("/api/chat", { ...sample, paidRequestId: randomUUID() }, creator)).status, 503);
});
