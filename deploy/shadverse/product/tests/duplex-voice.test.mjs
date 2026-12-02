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
import { chromium } from "playwright";
import { addUser, openStore } from "../auth.mjs";
import { openDuplexVoice } from "../duplex-voice.mjs";
import { encodeVoiceWav, voiceActivity } from "../web/identity/voice-activity.js";

const key = "sk-nabegheapi-voice-test-key";
const routes = { sttModel: "nabeghe/transcribe", ttsModel: "nabeghe/voice-hd", voice: "reviewed-man-fa" };
async function setup(t) {
  const state = await mkdtemp(join(tmpdir(), "jarvis-duplex-"));
  const write = async (name, value) => {
    const path = join(state, name);
    await writeFile(path, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
    return path;
  };
  const keyFile = await write("voice.key", key);
  t.after(() => rm(state, { recursive: true, force: true }));
  return { state, write, terms: { ...routes, creatorApproved: true, language: "fa", keyFile,
    maxTotalRial: 40, maxRequestRial: 12 } };
}

test("VAD rejects quiet and playback leakage, captures pre-roll and produces bounded 16 kHz WAV", () => {
  const turns = [];
  let started = 0;
  const frame = (power) => new Float32Array(960).fill(power);
  const feed = voiceActivity(48000, { onSpeech() { started++; }, onTurn: (frames) => turns.push(frames) });
  for (let i = 0; i < 40; i++) feed(frame(0.023), 0.12);
  assert.equal(started, 0);
  for (let i = 0; i < 9; i++) feed(frame(0.002));
  for (let i = 0; i < 20; i++) feed(frame(0.09), 0.12);
  assert.equal(started, 1);
  assert.equal(turns.length, 0);
  for (let i = 0; i < 26; i++) feed(frame(0.002));
  assert.equal(turns.length, 1);
  const wav = Buffer.from(encodeVoiceWav(turns[0], 48000), "base64");
  assert.equal(wav.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  assert.equal(wav.readInt16LE(44), 65);
  assert.ok(wav.length < 384_000);
});

test("voice quotes, identities, private TTS permits and the persistent local cap fail closed", async (t) => {
  const { state, write, terms } = await setup(t);
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let quote = 12;
  const traffic = [];
  const provider = async (url, init) => {
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer " + key);
    const path = new URL(url).pathname;
    traffic.push([path, init.body]);
    if (path.endsWith("/quote")) return Response.json({ ok: true, estimated_rial: quote });
    if (path.endsWith("/transcriptions")) return Response.json({ text: "سلام" });
    return new Response("ID3fixture", { headers: { "content-type": "audio/mpeg" } });
  };
  assert.equal(await openDuplexVoice(db, state, provider), null);
  await write("voice-duplex.json", { ...terms, creatorApproved: false });
  assert.equal(await openDuplexVoice(db, state, provider), null);
  await write("voice-duplex.json", terms);
  let duplex = await openDuplexVoice(db, state, provider);
  let lease = duplex.authorize("session");
  const stt = { lease, id: randomUUID(), wav: encodeVoiceWav([new Float32Array(16000)], 16000) };
  const call = (payload, override = {}) => duplex.process({
    kind: "transcribe", session: "session", owner: 1, signal: new AbortController().signal,
    permitted: () => true, forbidden: "gateway-secret", readReply: () => "پاسخ محفوظ", payload, ...override,
  });
  assert.equal((await call(stt, { session: "member" })).error, "duplex_unavailable");
  assert.equal((await call({ ...stt, wav: "b2xk" })).error, "invalid");
  assert.equal(traffic.length, 0);
  quote = 13;
  assert.equal((await call(stt)).error, "duplex_quote");
  assert.equal(traffic.length, 1);
  quote = 12;
  assert.deepEqual(await call(stt), { transcript: "سلام" });
  assert.equal((await call(stt)).error, "duplex_duplicate");
  assert.equal(traffic.at(-1)[1].get("language_code"), "fa");
  const ticket = duplex.issue("session", lease, { id: 8 });
  assert.equal((await call({ lease, ticket }, { kind: "synthesize", readReply: () => null })).error, "invalid");
  const tts = await call({ lease, ticket }, { kind: "synthesize" });
  assert.equal(tts.bytes.toString(), "ID3fixture");
  assert.deepEqual(JSON.parse(traffic.at(-1)[1]), { model: routes.ttsModel, input: "پاسخ محفوظ", voice: routes.voice });
  assert.equal((await call({ lease, ticket }, { kind: "synthesize" })).error, "duplex_duplicate");

  duplex = await openDuplexVoice(db, state, provider);
  assert.equal((await call({ ...stt, id: randomUUID() })).error, "duplex_unavailable");
  lease = duplex.authorize("session");
  assert.equal((await call({ ...stt, lease, id: randomUUID() })).transcript, "سلام");
  assert.equal((await call({ ...stt, lease, id: randomUUID() })).error, "duplex_budget");
  assert.equal(db.prepare("SELECT SUM(reserved) AS rials FROM voice_duplex_attempts").get().rials, 36);
  duplex.clear("session", lease);
  assert.equal(duplex.admits("session", lease), false);
});

async function verifyPrimaryMic(t, contextOptions) {
  const { state, write, terms } = await setup(t);
  await write("voice-duplex.json", { ...terms, ttsModel: "nabeghe/voice", voice: "tmjwTYKW6oHk6qNRE4fA",
    sttQuote: { transport: "json", secondsField: "duration_seconds", language: false } });
  const gatewayKey = await write("gateway.key", randomUUID());
  const password = randomUUID();
  const db = openStore(state);
  await addUser(db, "creator", password, "creator");
  await db.close();
  const policy = await write("policy", { dailyTokens: 10_000, dailySpendMicros: 0, routes: [], catalog: { models: [] } });
  // Reuse the deployed economy route with a narrowly scoped synthetic prior smoke.
  const seeded = openStore(state);
  seeded.exec(`CREATE TABLE model_nabeghe_web_smoke (singleton INTEGER PRIMARY KEY, owner INTEGER NOT NULL,
    started INTEGER NOT NULL, attested_irr INTEGER NOT NULL, evidence TEXT)`);
  seeded.prepare("INSERT INTO model_nabeghe_web_smoke VALUES (1,1,?,100000,?)").run(Date.now(), '{"outcome":"response_received"}');
  seeded.close();
  await write("nabeghe-chat-local.json", { keyFile: terms.keyFile, priorAllocationRial: 0, requestAllocationRial: 5_000 });
  const fixtures = createServer().listen(0, "127.0.0.1");
  await once(fixtures, "listening");
  const preload = await write("fixture.mjs", `
    import https from "node:https";
    import { request } from "node:http";
    import { syncBuiltinESMExports } from "node:module";
    let speech = 0;
    globalThis.fetch = async (url, opts) => {
      if (!url.startsWith("https://nabegheapi.ir/v1/audio/")) throw Error("Unexpected request");
      if (url.endsWith("/transcriptions/quote")) {
        const payload = JSON.parse(opts.body);
        if (payload.model !== "nabeghe/transcribe" || !Number.isInteger(payload.duration_seconds))
          throw Error("Saeed quote hotfix not in effect");
        return Response.json({ ok: true, estimated_rial: 3 });
      }
      if (url.endsWith("/speech/quote") || url.endsWith("/speech")) {
        const payload = JSON.parse(opts.body);
        if (payload.voice !== "tmjwTYKW6oHk6qNRE4fA" || payload.model !== "nabeghe/voice")
          throw Error("Saeed voice configuration was lost");
        if (url.endsWith("/quote")) return Response.json({ ok: true, estimated_rial: 3 });
      }
      if (url.endsWith("/transcriptions")) return Response.json({text: "پیام صوتی " + ++speech});
      if (url.endsWith("/speech")) return new Response("ID3test", {headers: {"content-type": "audio/mpeg"}});
      throw Error("Unexpected request");
    };
    https.request = (url, opts, callback) => {
      if (url !== "https://nabegheapi.ir/v1/chat/completions") throw Error("Unexpected request");
      return request("http://127.0.0.1:${fixtures.address().port}/chat", opts, callback);
    };
    syncBuiltinESMExports();
  `);
  const modelCalls = [];
  fixtures.on("request", async (req, res) => {
    const buffers = [];
    for await (const chunk of req) buffers.push(chunk);
    modelCalls.push(JSON.parse(Buffer.concat(buffers)));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ model: "example/fixture", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      choices: [{ message: { role: "assistant", content: "پاسخ صوتی " + modelCalls.length } }] }));
  });
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port, origin = "http://localhost:" + port;
  await new Promise((done) => reserve.close(done));
  const child = spawn(process.execPath, ["--import", preload, new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state,
      JARVIS_GATEWAY_CREATOR: "creator", JARVIS_GATEWAY_TOKEN_FILE: gatewayKey,
      JARVIS_GATEWAY_PORT: String(fixtures.address().port), JARVIS_MODEL_POLICY_FILE: policy },
  });
  const exited = once(child, "exit");
  t.after(async () => {
    child.kill(); await exited;
    fixtures.closeAllConnections(); await new Promise((done) => fixtures.close(done));
  });
  child.stderr.on("data", (chunk) => t.diagnostic(chunk.toString()));
  await Promise.race([once(child.stdout, "data"), exited.then(() => assert.fail("App exited"))]);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", ...contextOptions });
  page.setDefaultTimeout(7500);
  await page.addInitScript(() => {
    const fixture = window.duplexFixture = { players: [], stopped: 0, closed: 0, opened: 0, legacy: 0 };
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      static available() { fixture.legacy++; throw Error("Primary mic must not probe browser speech"); }
      constructor() { fixture.legacy++; throw Error("Primary mic must not start browser speech"); }
    };
    const track = { stop() { fixture.closed++; } };
    navigator.mediaDevices.getUserMedia = async () => {
      fixture.opened++;
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    };
    class Node {
      connect(next) { return next; }
      disconnect() {}
    }
    window.AudioContext = class {
      state = "running"; sampleRate = 16000; destination = new Node();
      audioWorklet = { async addModule() {} };
      async resume() {}
      async close() { this.state = "closed"; }
      createAnalyser() { return Object.assign(new Node(), { getFloatTimeDomainData: (array) => array.fill(0.08) }); }
      createMediaStreamSource() { return new Node(); }
      createGain() { return Object.assign(new Node(), { gain: {} }); }
      async decodeAudioData() { return {}; }
      createBufferSource() { return Object.assign(new Node(), {
        start() { fixture.players.push(this); }, stop() { fixture.stopped++; this.onended?.(); },
      }); }
    };
    window.AudioWorkletNode = class extends Node {
      port = fixture.port = { close() { this.onmessage = null; } };
    };
    fixture.turn = () => {
      for (let index = 0; index < 49; index++)
        fixture.port.onmessage({ data: new Float32Array(320).fill(index < 22 ? 0.12 : 0.001) });
    };
  });

  const mediaRequests = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/api/voice/") && req.method() === "POST") mediaRequests.push(req.url());
  });
  await page.goto(origin + "/login?lang=fa");
  await page.locator("#auth [name=name]").fill("creator");
  await page.locator("#auth [name=password]").fill(password);
  await page.locator("#auth [type=submit]").click();
  await page.locator('[data-action="routing-load"]').click();
  await page.locator("#routing-mode").selectOption("manual");
  await page.locator("#routing-route").selectOption("nabeghe-creator-chat");
  const session = await page.evaluate(async () => (await fetch("/api/session")).json());
  assert.equal(session.role, "creator");
  assert.equal(session.duplexVoice, true);
  const start = page.locator('.voice-stage [data-action="mic"]');
  page.once("dialog", async (dialog) => {
    assert.match(dialog.message(), /نبغه/u);
    await dialog.dismiss();
  });
  await start.click();
  await page.locator("#audio-status").filter({ hasText: "گفت‌وگوی صوتی آغاز نشد." }).waitFor();
  assert.equal(mediaRequests.length, 0);
  assert.equal(await page.evaluate(() => window.duplexFixture.opened), 0);
  await page.evaluate(() => {
    window.duplexFixture.worklet = window.AudioWorkletNode;
    window.AudioWorkletNode = undefined;
  });
  await start.click();
  await page.locator("#audio-status").filter({ hasText: "مرورگر از دریافت و پخش هم‌زمان صدا پشتیبانی نمی‌کند." }).waitFor();
  assert.equal(mediaRequests.length, 0);
  await page.evaluate(() => { window.AudioWorkletNode = window.duplexFixture.worklet; });
  page.once("dialog", dialog => dialog.accept());
  await start.click();
  const phase = (name) => page.locator('.voice-stage[data-state="' + name + '"]').waitFor();
  await phase("listening");
  page.once("dialog", dialog => dialog.accept());
  await page.evaluate(() => window.duplexFixture.turn());
  await phase("speaking");
  await page.waitForFunction(() => Number(document.querySelector(".signal-meter meter")?.value) > 0.2);
  assert.equal(modelCalls.length, 1);
  page.once("dialog", dialog => dialog.accept());
  await page.evaluate(() => window.duplexFixture.turn());
  await page.waitForFunction(() => window.duplexFixture.players.length === 2);
  assert.equal(modelCalls.length, 2);
  assert.equal(await page.evaluate(() => window.duplexFixture.stopped), 1);
  await page.evaluate(() => window.duplexFixture.players.at(-1).onended());
  await phase("listening");
  await page.locator('[data-action="mic"]').click();
  await phase("paused");
  assert.equal(await page.evaluate(() => window.duplexFixture.closed), 1);
  assert.equal(await page.evaluate(() => window.duplexFixture.legacy), 0);
  const paths = mediaRequests.map((url) => new URL(url).pathname);
  assert.equal(paths.filter((path) => path === "/api/voice/transcribe").length, 2);
  assert.equal(paths.filter((path) => path === "/api/voice/synthesize").length, 2);
  assert.equal(paths[0], "/api/voice/duplex");
  assert.deepEqual(modelCalls.map(({ model }) => model), ["nabeghe/cheap", "nabeghe/cheap"]);
  const stored = new DatabaseSync(join(state, "gate.sqlite"), { readOnly: true });
  assert.equal(stored.prepare("SELECT COUNT(*) AS count FROM conversation_turns").get().count, 2);
  assert.equal(stored.prepare("SELECT SUM(reserved) AS rials FROM voice_duplex_attempts").get().rials, 12);
  stored.close();
}

for (const [label, options] of [
  ["desktop Chromium", { viewport: { width: 1440, height: 900 } }],
  ["iPhone Safari configuration", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 3, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }],
]) {
  test(`primary microphone starts Saeed, interrupts playback and resumes listening in ${label}`,
    { timeout: 42_000 }, (t) => verifyPrimaryMic(t, options));
}

test("Saeed STT quote adapter uses the verified field or multipart and redacts provider validation values", async (t) => {
  const { state, write, terms } = await setup(t);
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const secret = "PRIVATE-VALUE-DO-NOT-LOG";
  const logs = [];
  t.mock.method(console, "warn", (...parts) => logs.push(parts.join(" ")));
  const wav = encodeVoiceWav([new Float32Array(16001)], 16000);
  const calls = [];
  const provider = async (url, init) => {
    calls.push({ path: new URL(url).pathname, body: init.body, headers: init.headers });
    if (url.endsWith("/quote")) return calls.length === 1
      ? Response.json({ detail: [{ loc: ["body", "duration_seconds"], type: "missing", input: secret },
        { loc: ["body", secret], type: secret, msg: secret }] }, { status: 422 })
      : Response.json({ ok: true, estimated_rial: 3 });
    return Response.json({ text: "سلام" });
  };
  const submit = async (settings) => {
    await write("voice-duplex.json", { ...terms, ttsModel: "nabeghe/voice", voice: "tmjwTYKW6oHk6qNRE4fA",
      sttQuote: settings });
    const duplex = await openDuplexVoice(db, state, provider);
    const lease = duplex.authorize("session");
    return duplex.process({ session: "session", owner: 1, kind: "transcribe",
      payload: { lease, id: randomUUID(), wav }, permitted: () => true,
      forbidden: "gateway-secret", signal: new AbortController().signal });
  };
  assert.deepEqual(await submit({ transport: "json", secondsField: "duration_seconds", language: true }), { error: "duplex_quote" });
  assert.equal(calls.length, 1, "failed quote never dispatches transcription");
  assert.deepEqual(JSON.parse(calls[0].body), { model: routes.sttModel, duration_seconds: 2, language_code: "fa" });
  assert.match(logs[0], /duration_seconds/u);
  assert.ok(!logs[0].includes(secret));
  assert.deepEqual(await submit({ transport: "file", secondsField: null, language: true }), { transcript: "سلام" });
  assert.equal(calls[1].body.get("model"), routes.sttModel);
  assert.equal(calls[1].body.get("language_code"), "fa");
  assert.equal(calls[1].body.get("file").type, "audio/wav");
  assert.equal(calls[1].headers["Content-Type"], undefined, "fetch must supply the multipart boundary");
  assert.equal(calls[2].path, "/v1/audio/transcriptions");
});
