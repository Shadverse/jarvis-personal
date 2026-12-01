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
import { smokePrompt } from "../nabeghe-web-smoke.mjs";

test("Creator browser sends one isolated Nabeghe request with durable evidence", { timeout: 30_000 }, async (t) => {
  const state = await mkdtemp(join(tmpdir(), "jarvis-web-smoke-"));
  const db = openStore(state), password = randomUUID(), credential = "sk-nabegheapi-synthetic-key";
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  const keyFile = join(state, "key"), gatewayToken = join(state, "gateway"), policy = join(state, "policy");
  const write = (file, value) => writeFile(file, value, { mode: 0o600 });
  await write(keyFile, credential);
  await write(gatewayToken, randomUUID());
  await write(policy, JSON.stringify({ dailyTokens: 10_000, dailySpendMicros: 0, routes: [], catalog: { models: [] } }));
  const arm = join(state, "nabeghe-web-smoke.json");
  const activated = { confirmation: "nabeghe_web_smoke_once", keyFile, maxSpendableRial: 100_000,
    autoRechargeDisabled: true, expiresAt: Date.now() + 60_000 };

  const requests = [];
  let release, arrived;
  const gate = new Promise((done) => { release = done; });
  const called = new Promise((done) => { arrived = done; });
  const fixture = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks)), auth: req.headers.authorization });
    arrived();
    await gate;
    res.writeHead(200, { "content-type": "application/json", "x-nabeghe-cost-rial": "12.5",
      "x-nabeghe-upstream-model": "example/fixed-text", "x-request-id": "fixture-receipt" });
    res.end(JSON.stringify({ model: "nabeghe/cheap", choices: [{ message: { content: "تهران پایتخت ایران است." } }],
      usage: { prompt_tokens: 15, completion_tokens: 8, total_tokens: 23 } }));
  }).listen(0, "127.0.0.1");
  await once(fixture, "listening");
  const preload = join(state, "fixture.mjs");
  await write(preload, `
    import https from "node:https";
    import { request } from "node:http";
    import { syncBuiltinESMExports } from "node:module";
    https.request = (url, options, done) => {
      if (url !== "https://nabegheapi.ir/v1/chat/completions" || options.agent !== false)
        throw Error("Unexpected external request");
      return request("http://127.0.0.1:${fixture.address().port}/v1/chat/completions", options, done);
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
      JARVIS_GATEWAY_CREATOR: "creator", JARVIS_GATEWAY_TOKEN_FILE: gatewayToken,
      JARVIS_GATEWAY_PORT: String(fixture.address().port), JARVIS_MODEL_POLICY_FILE: policy },
  });
  const exited = once(app, "exit");
  t.after(async () => {
    release();
    app.kill();
    await exited;
    fixture.closeAllConnections();
    await new Promise((done) => fixture.close(done));
    db.close();
    await rm(state, { recursive: true, force: true });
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
  const operation = { operation: "nabeghe_web_smoke", confirm: true };
  const submit = (headers = creator, body = operation) => post("/api/models", body, headers);
  assert.equal((await submit()).status, 409);
  await write(arm, JSON.stringify(activated));
  assert.equal((await submit(member)).status, 403);
  assert.equal((await submit({ Cookie: creator.Cookie })).status, 403);
  assert.equal((await submit(creator, { ...operation, message: "rewrite" })).status, 400);
  assert.equal((await post("/api/chat", { message: "سلام", routing: { strategy: "manual", routeId: "economy" } }, creator)).status, 503);
  assert.equal(requests.length, 0);

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await page.goto(origin + "/login?lang=fa");
    await page.locator("#auth [name=name]").fill("creator");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator('#product-navigation [data-action="admin"]').click();
    const panel = page.locator("#nabeghe-web-smoke");
    await panel.getByText(smokePrompt, { exact: true }).waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    const click = panel.locator('[data-action="nabeghe-web-smoke"]').click();
    await called;
    assert.equal((await submit()).status, 409);
    release();
    await click;
    await panel.getByText("تهران پایتخت ایران است.", { exact: true }).waitFor();
    assert.equal(await panel.locator("pre").count(), 1);
    assert.ok((await panel.textContent()).includes("fixture-receipt"));
    assert.equal(await panel.locator("[data-action=nabeghe-web-smoke]").count(), 0);
  } finally {
    release();
    await browser.close();
  }
  assert.deepEqual(requests, [{
    path: "/v1/chat/completions", auth: "Bearer " + credential,
    body: { model: "nabeghe/cheap", messages: [{ role: "user", content: smokePrompt }],
      max_tokens: 100, n: 1, stream: false },
  }]);
  await rm(arm);
  await rm(keyFile);
  const stored = await (await fetch(origin + "/api/models", { headers: creator })).json();
  assert.equal(stored.smoke.state, "consumed");
  assert.deepEqual(stored.smoke.evidence.usage, { prompt_tokens: 15, completion_tokens: 8, total_tokens: 23 });
  assert.equal(stored.smoke.evidence.chargeRial, "12.5");
  assert.equal(stored.smoke.evidence.reportedUpstreamModel, "example/fixed-text");
  assert.ok(!JSON.stringify(stored).includes(credential));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM conversation_turns").get().n, 0);
});
