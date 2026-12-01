import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { crc32, deflateSync } from "node:zlib";
import { addUser, invite, openStore } from "../auth.mjs";
import { openVision } from "../vision.mjs";

function chunk(type, data) {
  const item = Buffer.alloc(12 + data.length);
  item.writeUInt32BE(data.length);
  item.write(type, 4);
  data.copy(item, 8);
  item.writeUInt32BE(crc32(item.subarray(4, -4)), item.length - 4);
  return item;
}

function png(color, metadata = true) {
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    ...(metadata ? [chunk("tEXt", Buffer.from("Comment\0private metadata"))] : []),
    chunk("IDAT", deflateSync(Buffer.from([0, color, 0, 0]))),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

test("restricted vision admission, image forwarding and usage through the authenticated server", async (t) => {
  const state = await mkdtemp(join(tmpdir(), "jarvis-vision-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const db = openStore(state);
  t.after(() => db.close());
  const password = randomUUID(),
    creatorToken = randomUUID(),
    visionToken = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  const put = async (name, value) => {
    const path = join(state, name);
    await writeFile(path, typeof value === "string" ? value : JSON.stringify(value), {
      mode: 0o600,
    });
    return path;
  };
  const requests = [];
  const probes = [];
  let creatorAnonymousStatus = 401;
  const respondToProbe = (req, res, name, token, body, anonymousStatus = 401) => {
    probes.push({ name, authorized: req.headers.authorization === "Bearer " + token, body });
    res.statusCode =
      req.headers.authorization === undefined
        ? anonymousStatus
        : req.headers.authorization === "Bearer " + token
          ? 400
          : 401;
    res.end(JSON.stringify({ error: { type: "invalid_request_error" } }));
  };
  const creatorUpstream = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    respondToProbe(
      req,
      res,
      "creator",
      creatorToken,
      JSON.parse(Buffer.concat(parts)),
      creatorAnonymousStatus,
    );
  }).listen(0, "127.0.0.1");
  await once(creatorUpstream, "listening");
  t.after(() => new Promise((resolve) => creatorUpstream.close(resolve)));
  let slow = false,
    canceled = false, streamFinish = null, streamSecret = null;
  const upstream = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = JSON.parse(Buffer.concat(parts));
    if (Object.keys(body).length === 0)
      return respondToProbe(req, res, "vision", visionToken, body);
    requests.push({ headers: req.headers, body });
    if (slow) {
      res.on("close", () => {
        canceled = true;
      });
      return;
    }
    if (body.stream === true) {
      res.setHeader("Content-Type", "text/event-stream");
      const emit = (name, value) => res.write(`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`);
      if (streamSecret) {
        emit("response.output_text.delta", { delta: streamSecret.slice(0, 12) });
        emit("response.output_text.delta", { delta: streamSecret.slice(12) });
      } else emit("response.output_text.delta", { delta: "پاسخ " });
      if (streamFinish) await streamFinish;
      emit("response.completed", { response: {
        status: "completed", usage: { input_tokens: 4, output_tokens: 3, total_tokens: 7 },
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "پاسخ آزمایشی" }] }],
      } });
      res.end();
      return;
    }
    res.end(
      JSON.stringify({
        status: "completed",
        usage: { input_tokens: 4, output_tokens: 3, total_tokens: 7 },
        output: [
          {
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text: "پاسخ آزمایشی" }],
          },
        ],
      }),
    );
  }).listen(0, "127.0.0.1");
  await once(upstream, "listening");
  t.after(() => new Promise((resolve) => upstream.close(resolve)));
  const visionPort = upstream.address().port;
  const config = JSON.stringify({
    gateway: {
      port: visionPort,
      bind: "loopback",
      auth: { mode: "token" },
      http: { endpoints: { responses: { enabled: true } } },
    },
    agents: { list: [{ id: "vision" }] },
    tools: { deny: ["*"] },
  });
  const approved = {
    authentication: true,
    eligibility: true,
    noCharge: true,
    gatewayFallbacksDisabled: true,
  };
  const modelPolicyFile = await put("models.json", {
    dailyTokens: 2250,
    dailySpendMicros: 0,
    catalog: {
      models: [
        { key: "local/text", input: "text", contextWindow: 1000, available: true },
        { key: "local/image", input: "text+image", contextWindow: 1000, available: true },
        { key: "local/paid", input: "text+image", contextWindow: 1000, available: true },
      ],
    },
    routes: ["text", "image", "paid"].map((id) => ({
      id,
      model: "local/" + id,
      authentication: "local",
      languages: ["fa"],
      priority: id === "image" ? 10 : 0,
      cost: id === "paid" ? "paid" : "free",
      tasks: ["chat"],
      maxOutputTokens: 100,
      verification: approved,
    })),
  });
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const productPort = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + productPort;
  const admission = {
    port: visionPort,
    tokenFile: await put("vision-token", visionToken),
    configFile: await put("vision-config", config),
    configSha256: createHash("sha256").update(config).digest("hex"),
    expires: Date.now() + 100_000,
    modelPolicyFile,
    evidence: {
      phaseAPreflight: true,
      privateIngress: true,
      effectiveDenyAllTools: true,
      noPaidFallbacks: true,
      noCostRoute: true,
      privateRetention: true,
      imageContinuity: true,
    },
  };
  const creator = { port: creatorUpstream.address().port, token: creatorToken, creator: "creator" };
  await assert.rejects(
    openVision(
      db,
      creator,
      productPort,
      await put("bad-admission", { ...admission, port: creator.port }),
    ),
    /Invalid restricted vision admission/,
  );
  const env = {
    PATH: process.env.PATH,
    PORT: String(productPort),
    JARVIS_ORIGIN: origin,
    JARVIS_STATE: state,
    JARVIS_GATEWAY_PORT: String(creator.port),
    JARVIS_GATEWAY_CREATOR: creator.creator,
    JARVIS_GATEWAY_TOKEN_FILE: await put("creator-token", creatorToken),
    JARVIS_VISION_ADMISSION_FILE: await put("admission", admission),
  };
  const check = (overrides = {}) =>
    promisify(execFile)(
      process.execPath,
      [new URL("../manage.mjs", import.meta.url).pathname, "check-vision-gateway"],
      { env: { ...env, JARVIS_STATE: "", ...overrides } },
    );
  creatorAnonymousStatus = 200;
  await assert.rejects(check(), (error) => {
    assert.deepEqual(JSON.parse(error.stdout), {
      stage: "creator",
      status: "unexpected_anonymous_status",
    });
    return true;
  });
  assert.deepEqual(probes.splice(0), [{ name: "creator", authorized: false, body: {} }]);
  creatorAnonymousStatus = 401;
  const checked = await check();
  assert.deepEqual(JSON.parse(checked.stdout), {
    stage: "vision",
    status: "ready_for_live_review",
  });
  assert.ok(!checked.stdout.includes(visionToken) && !checked.stdout.includes(creatorToken));
  assert.deepEqual(
    probes,
    ["creator", "vision"].flatMap((name) =>
      [false, true].map((authorized) => ({ name, authorized, body: {} })),
    ),
  );
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env,
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
  });
  await Promise.race([
    once(server.stdout, "data"),
    exit.then(() => assert.fail("Server did not start")),
  ]);
  const post = (path, body, headers, signal) =>
    fetch(origin + "/api/" + path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  const login = async (name) => {
    const response = await post("login", { name, password });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(!JSON.stringify(data).includes(visionToken));
    return { Cookie: response.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": data.csrf };
  };
  const ask = (body, headers, signal) =>
    post("vision", { message: "این چیست؟", ...body }, headers, signal);
  const account = await login("creator");
  const member = await login("member");
  assert.equal((await ask({ image: png(1) })).status, 401);
  assert.equal((await ask({ image: png(1) }, member)).status, 403);
  assert.equal((await ask({ image: png(1) }, { Cookie: account.Cookie })).status, 403);
  assert.equal((await ask({ image: "AAAA" }, account)).status, 400);
  const first = await ask({ image: png(1) }, account);
  assert.equal(first.status, 200);
  const { context, reply } = await first.json();
  assert.equal(reply, "پاسخ آزمایشی");
  assert.equal(requests[0].headers.authorization, "Bearer " + visionToken);
  assert.equal(requests[0].headers["x-openclaw-model"], "local/image");
  assert.equal(requests[0].body.model, "openclaw/vision");
  assert.equal(requests[0].body.input[0].content[0].text, 'User question: "این چیست؟"');
  assert.deepEqual(requests[0].body.input[0].content[1].source, {
    type: "base64",
    media_type: "image/png",
    data: png(1, false),
  });
  assert.equal((await ask({ context }, await login("creator"))).status, 409);
  assert.equal((await ask({ context, image: png(2) }, account)).status, 409);
  assert.equal((await ask({ context }, account)).status, 200);
  assert.equal(requests[0].body.user, requests[1].body.user);
  assert.equal(requests[1].body.input[0].content.length, 1);
  assert.equal((await post("vision", { clear: true }, account)).status, 200);
  assert.equal((await ask({ context }, account)).status, 409);
  const chrome = process.env.CHROMIUM || "/usr/bin/chromium";
  let browserTurns = 0;
  if (existsSync(chrome)) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const browser = await chromium.launch({
      executablePath: chrome,
      args: ["--enable-unsafe-swiftshader"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 360, height: 740 },
        isMobile: true,
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(5000);
      await page.addInitScript(() => {
        window.fixture = { streams: [], facing: [], spoken: [], deny: false, recognitions: 0 };
        function stream() {
          const canvas = document.createElement("canvas");
          canvas.width = 32;
          canvas.height = 24;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#0488ff";
          ctx.fillRect(0, 0, 32, 24);
          const capture = canvas.captureStream(15);
          window.fixture.streams.push({ canvas, capture });
          return capture;
        }
        navigator.mediaDevices.getUserMedia = async ({ video }) => {
          if (!video) {
            const track = { stop() {} };
            return { getAudioTracks: () => [track], getTracks: () => [track] };
          }
          if (window.fixture.deny) throw new DOMException("Denied", "NotAllowedError");
          window.fixture.facing.push(video.facingMode.ideal);
          return stream();
        };
        navigator.mediaDevices.getDisplayMedia = async () => stream();
        window.SpeechRecognition = class {
          processLocally = false;
          static async available({ langs, processLocally }) {
            if (langs[0] !== "fa-IR" || !processLocally) throw Error("Remote speech");
            return "available";
          }
          start() {
            window.fixture.recognitions++;
            if (window.fixture.recognitions > 2) return;
            const result = Object.assign([{ transcript: "این تصویر چیست؟" }], { isFinal: true });
            queueMicrotask(() => this.onresult?.({ results: [result] }));
          }
          abort() {}
        };
        window.SpeechSynthesisUtterance = class {
          constructor(text) {
            this.text = text;
          }
        };
        Object.defineProperty(window, "speechSynthesis", {
          value: {
            getVoices: () => [{ lang: "fa-IR", localService: true }],
            speak(utterance) {
              window.fixture.spoken.push(utterance.text);
              queueMicrotask(() => utterance.onend?.());
            },
            cancel() {},
          },
        });
      });
      await page.goto(origin + "/login");
      await page.locator("#auth [name=name]").fill("creator");
      await page.locator("#auth [name=password]").fill(password);
      await page.locator("#auth [type=submit]").click();
      await page.locator("#draft").waitFor();
      await page.locator(".mobilemenu").click();
      await page.locator('nav [data-action="vision"]').click();
      assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
      const action = (key) => page.locator(`[data-action="vision-${key}"]`);
      const videoReady = () =>
        page.waitForFunction(() => document.querySelector("#vision-video")?.videoWidth > 0);
      const tracks = () =>
        page.evaluate(() =>
          window.fixture.streams.map(({ capture }) => capture.getVideoTracks()[0].readyState),
        );
      await page.evaluate(() => {
        window.fixture.deny = true;
      });
      await action("camera").click();
      await page.getByText(/دسترسی داده نشد/).waitFor();
      await page.evaluate(() => {
        window.fixture.deny = false;
      });
      await action("camera").click();
      await videoReady();
      await action("frame").waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-action="vision-frame"]').disabled);
      await page.locator("#vision-facing").selectOption("user");
      await videoReady();
      assert.deepEqual(await page.evaluate(() => window.fixture.facing), ["environment", "user"]);
      assert.deepEqual(await tracks(), ["ended", "live"]);
      await action("frame").click();
      await page.locator("img.vision-media").waitFor();
      assert.equal(requests.length, 2);
      await action("camera-off").click();
      assert.deepEqual(await tracks(), ["ended", "ended"]);
      await action("continuous").click();
      await page.waitForFunction(
        () =>
          window.fixture.spoken.length === 2 ||
          document.querySelector('[data-vision-state="error"]'),
      );
      assert.equal(
        await page.evaluate(() => window.fixture.spoken.length),
        2,
        await page.locator("[data-vision-state] [role=status]").textContent(),
      );
      assert.deepEqual(await page.evaluate(() => window.fixture.spoken), [
        "پاسخ آزمایشی",
        "پاسخ آزمایشی",
      ]);
      await action("stop").click();
      await page.locator('[data-vision-state="interrupted"]').waitFor();
      browserTurns = 2;
      assert.equal(requests[2].body.input[0].content[1].type, "input_image");
      assert.equal(requests[3].body.input[0].content.length, 1);
      await action("screen").click();
      await videoReady();
      await action("frame").click();
      await page.locator("img.vision-media").waitFor();
      assert.deepEqual(await tracks(), ["ended", "ended", "ended"]);
      await page.locator("#vision-file").setInputFiles({
        name: "synthetic.png",
        mimeType: "image/png",
        buffer: Buffer.from(png(7), "base64"),
      });
      await page.waitForFunction(
        () => document.querySelector("img.vision-media")?.naturalWidth === 1,
      );
      const oversized = Buffer.from(png(7), "base64");
      oversized.writeUInt32BE(9000, 16);
      await page.locator("#vision-file").setInputFiles({ name: "oversized.png", mimeType: "image/png", buffer: oversized });
      await page.getByText(/تصویر معتبر و با اندازه/u).waitFor();
      await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: undefined }));
      await page.locator('[data-action="lang"]').click();
      assert.ok(await action("screen").isDisabled());
      await page.getByText(/upload a screenshot/u).waitFor();
      await action("camera").click();
      await videoReady();
      await page.locator(".mobilemenu").click();
      await page.locator('nav [data-action="main"]').click();
      assert.deepEqual(await tracks(), ["ended", "ended", "ended", "ended"]);
      assert.equal(requests.length, 4);
    } finally {
      await browser.close();
    }
  }
  slow = true;
  const control = new AbortController();
  const pending = ask({ image: png(1) }, account, control.signal);
  const rejected = assert.rejects(pending, { name: "AbortError" });
  for (let tries = 0; tries < 100 && requests.length !== 3 + browserTurns; tries++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requests.length, 3 + browserTurns);
  control.abort();
  await rejected;
  for (let tries = 0; tries < 100 && !canceled; tries++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(canceled, true);
  // A stop request from a still-connected browser must settle the analysis HTTP request too.
  db.prepare("UPDATE model_attempts SET status='completed' WHERE status='uncertain'").run();
  canceled = false;
  const stopped = ask({ image: png(1) }, account, AbortSignal.timeout(2000));
  void stopped.catch(() => {});
  for (let tries = 0; tries < 100 && requests.length !== 4 + browserTurns; tries++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requests.length, 4 + browserTurns);
  assert.equal((await post("vision", { clear: true }, member)).status, 403);
  assert.equal((await post("vision", { clear: true }, account)).status, 200);
  const canceledResponse = await stopped;
  assert.equal(canceledResponse.status, 409);
  assert.deepEqual(await canceledResponse.json(), { error: "vision_canceled" });
  // The HTTP response and the upstream socket close are independent notifications.
  for (let tries = 0; tries < 100 && !canceled; tries++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(canceled, true);
  const usage = db.prepare("SELECT total,status FROM model_attempts ORDER BY rowid").all();
  assert.deepEqual(
    usage.map(({ total, status }) => [total, status]),
    [
      ...Array.from({ length: 2 + browserTurns }, () => [7, "completed"]),
      [null, "completed"],
      [null, "uncertain"],
    ],
  );
  // Model a healthy route with an unmeasured completed receipt. That reserve
  // must still count even once the failure cooldown no longer applies.
  db.prepare("UPDATE model_attempts SET status='completed' WHERE status='uncertain'").run();
  const capped = await ask({ image: png(1) }, account);
  assert.equal(capped.status, 429);
  assert.equal((await capped.json()).error, "token_budget");
  await writeFile(admission.configFile, config + "\n");
  const changed = await ask({ image: png(1) }, account);
  assert.equal(changed.status, 503);
  assert.equal((await changed.json()).error, "vision_unavailable");
  assert.equal(requests.length, 4 + browserTurns);
  // A separate acceptance case starts with a fresh synthetic daily budget.
  await writeFile(admission.configFile, config);
  db.exec("DELETE FROM attempts; DELETE FROM model_attempts");
  slow = false;
  const { thread } = await (await post("conversations", { operation: "create", title: "Vision thread" }, account)).json();
  assert.equal((await ask({ image: png(1), threadId: randomUUID(), stream: true }, account)).status, 404);
  const startStream = async () => {
    let release;
    streamFinish = new Promise((resolve) => { release = resolve; });
    const response = await ask({ message: "پرسش خصوصی تصویر", image: png(1), threadId: thread.id, stream: true }, account);
    assert.match(response.headers.get("content-type"), /^text\/event-stream/u);
    return { response, release };
  };
  const { response, release } = await startStream();
  const reader = response.body.getReader();
  const firstDelta = await reader.read();
  assert.match(Buffer.from(firstDelta.value).toString(), /event: delta/u);
  const history = () => fetch(origin + "/api/conversation?thread=" + thread.id, { headers: account }).then((r) => r.json());
  assert.equal((await history()).turns.length, 0);
  release();
  let end = "";
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    end += Buffer.from(part.value).toString();
  }
  assert.match(end, /event: result/u);
  const linked = (await history()).turns;
  assert.equal(linked.length, 1);
  assert.equal(linked[0].message, "پرسش خصوصی تصویر");
  assert.equal(linked[0].reply, "پاسخ آزمایشی");
  assert.equal(Object.hasOwn(linked[0], "image"), false);
  const lastContext = JSON.parse(end.split("\n").find((line) => line.startsWith("data: ")).slice(6)).context;
  assert.equal((await ask({ context: lastContext }, account)).status, 409);
  const interruptedStream = await startStream();
  const guardian = (operation) => post("guardian", { operation, target: "vision" }, account);
  assert.equal((await guardian("pause")).status, 200);
  assert.equal((await ask({ image: png(1) }, account)).status, 503);
  const switches = await (await fetch(origin + "/api/guardian", { headers: account })).json();
  assert.equal(switches.features.find(({ id }) => id === "inference").paused, false);
  assert.match(await interruptedStream.response.text(), /"error":"feature_paused"/u);
  interruptedStream.release();
  assert.equal((await history()).turns.length, 1);
  assert.equal((await guardian("resume")).status, 200);
  db.exec("DELETE FROM model_attempts");
  streamFinish = null;
  streamSecret = creatorToken;
  const sanitized = await ask({ image: png(1), stream: true }, account);
  assert.equal(sanitized.status, 502);
  assert.doesNotMatch(await sanitized.text(), new RegExp(creatorToken.slice(0, 12), "u"));
});
