import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";
import { createModelRegistry, loadModelPolicy } from "../models.mjs";

const luna = "openai/gpt-6-luna", astra = "openai/gpt-6-astra";
const policy = () => ({
  mode: "creator-siwc", dailyTokens: 10_000, dailySpendMicros: 0,
  catalog: { models: [luna, astra].map(key => ({ key, input: "text+image", available: true, contextWindow: 800 })) },
  routes: [["luna", luna], ["astra", astra]].map(([slot, model]) => ({
    id: "siwc-" + slot, model, authentication: "siwc", cost: "free",
    languages: ["fa", "en"], tasks: ["chat"], priority: slot === "luna" ? 9 : 0,
    maxOutputTokens: 80, dailyRequests: 3,
    review: { accountScope: true, quota: true, dataRetention: true, effectiveToolPolicy: true, expires: Date.now() + 60_000 },
    verification: { authentication: true, eligibility: true, noCharge: true, gatewayFallbacksDisabled: true,
      planUsageGranted: true, includedAllowanceOnly: true, apiKeyDisabled: true, gatewayRetriesDisabled: true,
      singleBillableCall: true, completeUsageMetering: true, supportedLocation: true },
  })),
});

test("Creator SIWC pins the default, caps both models and holds uncertain accounting", { timeout: 20_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-siwc-"));
  const db = openStore(dir), password = randomUUID(), token = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  const policyFile = join(dir, "models.json"), tokenFile = join(dir, "token");
  const save = (candidate) => writeFile(policyFile, JSON.stringify(candidate), { mode: 0o600 });
  const settings = { allowCreatorSiwc: true, requireReview: true };
  const draft = policy();
  draft.routes[0].verification.gatewayRetriesDisabled = false;
  await save(draft);
  assert.equal((await loadModelPolicy(policyFile, settings)).routes[0].eligible, false);
  await assert.rejects(loadModelPolicy(policyFile, { ...settings, requirePlans: true }));
  await assert.rejects(loadModelPolicy(policyFile));
  await save({ ...policy(), mode: undefined });
  assert.equal((await loadModelPolicy(policyFile, settings)).routes[0].eligible, false);
  await save(policy());
  await writeFile(tokenFile, token, { mode: 0o600 });

  const requests = [];
  let outcome = "ok";
  const gateway = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const model = req.headers["x-openclaw-model"];
    const body = JSON.parse(Buffer.concat(chunks));
    requests.push({ model, body });
    if (outcome === "reject") {
      res.writeHead(400);
      res.end(JSON.stringify({ error: { type: "invalid_request_error",
        message: `Model '${model}' is not allowed for agent 'jarvis-siwc'.` } }));
      return;
    }
    const result = { status: "completed", model: "openclaw:jarvis-siwc",
      ...(outcome === "ok" ? { usage: { input_tokens: 14, output_tokens: 5, total_tokens: 19 } } : {}),
      output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "پاسخ آزمایشی" }] }] };
    if (body.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end("event: response.completed\ndata: " + JSON.stringify({ response: result }) + "\n\n");
    } else res.end(JSON.stringify(result));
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
  const post = (path, body, headers) => fetch(origin + path, { method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  async function login(name) {
    const result = await post("/api/login", { name, password });
    assert.equal(result.status, 200);
    return { Cookie: result.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": (await result.json()).csrf };
  }
  const creator = await login("creator"), member = await login("member");
  const chat = (routing, headers = creator, extra = {}) => post("/api/chat", { message: "سلام", routing, ...extra }, headers);
  const manual = { strategy: "manual", routeId: "siwc-astra" };
  assert.equal((await chat(manual, member)).status, 403);
  assert.equal((await fetch(origin + "/api/models", { headers: member })).status, 403);
  assert.equal((await chat({ strategy: "manual", routeId: "nabeghe" })).status, 503);
  assert.equal(requests.length, 0);
  outcome = "reject";
  assert.equal((await chat()).status, 502);
  assert.deepEqual(requests.map(({ model }) => model), [luna]);
  outcome = "ok";
  assert.equal((await chat({ strategy: "balanced" })).status, 200);
  assert.equal((await chat()).status, 200);
  assert.equal((await chat()).status, 429);
  assert.equal(requests.length, 3);

  for (let i = 0; i < 3; i++) assert.equal((await chat(manual)).status, 200);
  assert.equal((await chat(manual)).status, 429);
  assert.deepEqual(requests.map(({ model }) => model), [luna, luna, luna, astra, astra, astra]);
  assert.ok(requests.every(({ body }) => body.model === "openclaw:jarvis-siwc" &&
    body.tool_choice === "none" && body.user.startsWith("shadverse-siwc:") && body.max_output_tokens === 80));
  // Move only the closed attempts to a previous UTC day to exercise the next quota window.
  db.prepare("UPDATE model_attempts SET started=started-86400000").run();
  outcome = "unmetered";
  assert.deepEqual(await (await chat(manual, creator, { stream: true })).json(), { error: "siwc_metering" });
  assert.equal((await chat(manual)).status, 503);
  assert.equal((await post("/api/models", { id: "siwc-astra", paused: false }, creator)).status, 400);
  const registry = createModelRegistry(db, await loadModelPolicy(policyFile, settings));
  assert.equal(registry.inspect().routes.find((route) => route.id === "siwc-astra").accountingHeld, true);
  assert.equal(registry.forPlan("ultra").length, 0);
  assert.equal(requests.length, 7);
  outcome = "ok";
  assert.equal((await chat()).status, 200);
});

test("an interrupted reserved SIWC attempt cannot be replayed after registry restart", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-siwc-ledger-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "models.json");
  await writeFile(file, JSON.stringify(policy()), { mode: 0o600 });
  const parsed = await loadModelPolicy(file, { allowCreatorSiwc: true });
  const db = openStore(dir);
  const registry = createModelRegistry(db, parsed);
  const attempt = registry.reserve("سلام", new Set(), "سلام", { owner: 1 });
  assert.equal(attempt.route.model, luna);
  db.close();
  const recovered = openStore(dir);
  try {
    const reopened = createModelRegistry(recovered, parsed);
    assert.deepEqual(reopened.reserve("سلام", new Set(), "سلام", { owner: 1 }), { error: "no_model" });
    assert.equal(reopened.inspect().routes.find((route) => route.id === "siwc-luna").accountingHeld, true);
    assert.equal(reopened.setPaused("siwc-luna", false), false);
    assert.deepEqual(reopened.reserve("سلام", new Set(), "سلام", { owner: 2, plan: "ultra" }), { error: "no_model" });
  } finally {
    recovered.close();
  }
});
