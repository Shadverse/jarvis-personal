import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { addUser, openStore } from "../auth.mjs";
import { copyState, inspectState, rollbackState } from "../release.mjs";

const chrome = process.env.CHROMIUM || "/usr/bin/chromium";
test("meeting audio has private sequenced storage and releases the foreground microphone", { timeout: 35000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-audio-"));
  const password = randomUUID();
  const db = openStore(dir);
  await addUser(db, "creator", password, "creator");
  await addUser(db, "othercreator", password, "creator");
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + port;
  const python = execFileSync("python3", ["-I", "-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).trim();
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: dir, JARVIS_SESSION_ADMIN: "creator", JARVIS_MEETING_AUDIO_PYTHON: python },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), exit.then(() => assert.fail("App exited"))]);
  const post = (route, body, headers = {}) => fetch(origin + "/api/" + route, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  async function login(name) {
    const res = await post("login", { name, password });
    assert.equal(res.status, 200);
    return { Cookie: res.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": (await res.json()).csrf };
  }
  const owner = await login("creator");
  const other = await login("othercreator");
  const project = (await (await post("actions", {
    action: "project.create", input: { name: "Synthetic project" },
  }, owner)).json()).project.id;
  const details = { operation: "create", title: "Synthetic meeting", project, mode: "observer", participants: 2, retention: 7 };
  const id = (await (await post("meetings", details, owner)).json()).meeting.id;
  const begin = { operation: "start", id, consent: true, mime: "audio/webm;codecs=opus" };
  const audio = (body, who = owner) => post("meeting-audio", body, who);
  const download = (take, who = owner, manifest = false) =>
    fetch(origin + "/api/meeting-audio?take=" + take + (manifest ? "&manifest=1" : ""), { headers: who });
  assert.equal((await audio(begin)).status, 409);
  assert.equal((await audio(begin, other)).status, 404);
  assert.equal((await post("meetings", { operation: "start", id, consent: true }, owner)).status, 200);
  assert.equal((await audio({ ...begin, consent: false })).status, 400);
  assert.equal((await audio(begin, { Cookie: owner.Cookie })).status, 403);
  const capture = (await (await audio(begin)).json()).id;
  assert.equal((await audio(begin)).status, 409);
  const packet = { operation: "chunk", id: capture, seq: 0, elapsed: 2000, data: "GkXfowA=" };
  assert.equal((await audio(packet, other)).status, 404);
  const sameAccount = await login("creator");
  assert.equal((await audio(packet, sameAccount)).status, 409);
  assert.equal((await audio({ ...packet, data: "YWJj" })).status, 400);
  assert.equal((await audio(packet)).status, 200);
  assert.equal((await audio(packet)).status, 409);
  assert.equal((await audio({ ...packet, seq: 1, elapsed: 1999 })).status, 400);
  const tooLarge = Buffer.alloc(262145, 1).toString("base64");
  assert.equal((await audio({ ...packet, seq: 1, data: tooLarge })).status, 400);
  assert.equal((await download(capture)).status, 404);
  assert.equal((await audio({ operation: "pause", id: capture })).status, 200);
  assert.equal((await audio({ ...packet, seq: 1 })).status, 409);
  assert.equal((await audio({ operation: "resume", id: capture })).status, 200);
  assert.equal((await audio({ ...packet, seq: 1, elapsed: 4000, data: "eHl6" })).status, 200);
  assert.equal((await audio({ operation: "stop", id: capture })).status, 200);
  assert.equal((await download(capture, other)).status, 404);
  const transcription = { operation: "review", id, stage: "transcription", sources: [capture] };
  const reviewed = await post("meeting-pipeline", transcription, owner);
  assert.equal(reviewed.status, 200);
  const reviewResult = await reviewed.json();
  assert.equal(reviewResult.selected[0].chunks, 2);
  const rejectedProcessing = await post("meeting-pipeline", { operation: "request", approval: reviewResult.approval }, owner);
  assert.equal(rejectedProcessing.status, 422);
  assert.equal((await rejectedProcessing.json()).state, "blocked_validation");
  assert.equal((await post("meeting-pipeline", transcription, other)).status, 404);
  const validate = (take, who = owner) => post("meeting-pipeline", { operation: "validate_audio", id, take }, who);
  assert.equal((await validate(capture, other)).status, 404);
  assert.equal((await validate(capture)).status, 422);
  const stopped = await download(capture);
  assert.equal(stopped.headers.get("content-type"), "audio/webm");
  assert.deepEqual(Buffer.from(await stopped.arrayBuffer()), Buffer.concat([Buffer.from(packet.data, "base64"), Buffer.from("xyz")]));
  const manifest = (await (await download(capture, owner, true)).json()).chunks;
  assert.deepEqual(manifest.map(({ seq, elapsed }) => [seq, elapsed]), [[0, 2000], [1, 4000]]);
  const fresh = (await (await audio(begin)).json()).id;
  assert.equal((await audio({ ...packet, id: fresh })).status, 200);
  const backup = join(dir, "private-backup");
  const restored = join(dir, "fresh-restore");
  assert.equal((await copyState(dir, backup)).status, "backed_up");
  assert.deepEqual(await rollbackState(backup, restored, 0), { status: "restored", schema: 0 });
  assert.deepEqual(await inspectState(restored), { status: "ready", schema: 0 });
  const copy = openStore(restored);
  try {
    const review = copy.prepare("SELECT state,session FROM meeting_audio WHERE id=?").get(fresh);
    assert.equal(review.state, "interrupted");
    assert.equal(review.session, null);
    assert.equal(copy.prepare("SELECT count(*) AS n FROM sessions").get().n, 0);
    const bytes = copy.prepare("SELECT data FROM meeting_audio_chunks WHERE take=? ORDER BY seq").all(capture);
    assert.deepEqual(Buffer.concat(bytes.map(({ data }) => data)), Buffer.concat([
      Buffer.from(packet.data, "base64"), Buffer.from("xyz"),
    ]));
    assert.deepEqual(
      Buffer.from(copy.prepare("SELECT data FROM meeting_audio_chunks WHERE take=?").get(fresh).data),
      Buffer.from(packet.data, "base64"),
    );
  } finally {
    copy.close();
  }
  assert.equal((await audio({ operation: "pulse", id: fresh })).status, 200);
  assert.equal((await audio({ operation: "cancel", id: fresh })).status, 200);
  assert.equal((await audio({ operation: "delete", id: capture })).status, 200);
  assert.equal((await download(capture)).status, 404);

  const guardianTake = (await (await audio(begin)).json()).id;
  const guard = (operation) => post("guardian", { operation, target: "meeting_audio" }, owner);
  assert.equal((await post("guardian", { operation: "pause", target: "meeting_audio" }, other)).status, 403);
  assert.equal((await guard("pause")).status, 200);
  assert.equal((await audio({ ...packet, id: guardianTake })).status, 503);
  assert.equal((await guard("resume")).status, 200);
  assert.equal((await audio({ ...packet, id: guardianTake })).status, 409);
  assert.equal((await audio({ operation: "delete", id: guardianTake })).status, 200);

  if (existsSync(chrome)) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const browser = await chromium.launch({ executablePath: chrome, args: [
      "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
    ] });
    t.after(() => browser.close());
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(4500);
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.captureFixture = { deny: true, calls: 0, tracks: [] };
      navigator.mediaDevices.getUserMedia = async (options) => {
        const fixture = window.captureFixture;
        fixture.calls++;
        if (options.video || !options.audio) throw Error("Unexpected media request");
        if (fixture.deny) throw new DOMException("fixture", "NotAllowedError");
        const stream = await original(options);
        fixture.tracks.push(...stream.getTracks());
        return stream;
      };
    });
    await page.goto(origin + "/login");
    await page.locator("#auth [name=name]").fill("creator");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    const action = (name) => page.locator("[data-action='" + name + "']");
    const state = (name) => page.locator("[data-meeting-audio-state='" + name + "']").waitFor();
    await action("meetings").click();
    await action("meeting-open-" + id).click();
    const start = page.locator("#meeting-audio-start");
    await start.locator("[type=submit]").click();
    assert.equal(await page.evaluate(() => window.captureFixture.calls), 0);
    async function record() {
      await start.locator("[name=audioConsent]").check();
      await start.locator("[type=submit]").click();
    }
    await record();
    await state("denied");
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.length), 0);
    await page.evaluate(() => { window.captureFixture.deny = false; });
    await record();
    await state("recording");
    await action("meeting-audio-pause").click();
    await state("paused");
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).enabled), false);
    await action("meeting-audio-resume").click();
    await state("recording");
    await new Promise((resolve) => setTimeout(resolve, 250));
    await action("meeting-audio-stop").click();
    await state("stopped");
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).readyState), "ended");
    const link = page.getByRole("link", { name: "دانلود صدا" });
    await link.waitFor();
    const real = await page.request.get(new URL(await link.getAttribute("href"), origin).href);
    assert.equal(real.status(), 200);
    const webm = await real.body();
    assert.equal(webm.subarray(0, 4).toString("hex"), "1a45dfa3");
    const takeId = new URL(await link.getAttribute("href"), origin).searchParams.get("take");
    const proof = await validate(takeId);
    assert.equal(proof.status, 200, await proof.clone().text());
    assert.equal((await proof.json()).validation.status, "complete");
    const reviewed = await post("meeting-pipeline", { ...transcription, sources: [takeId] }, owner);
    assert.equal(reviewed.status, 200);
    const candidate = await post("meeting-pipeline", { operation: "request", approval: (await reviewed.json()).approval }, owner);
    assert.equal(candidate.status, 503);
    assert.equal((await candidate.json()).state, "blocked_provider");
    await page.getByRole("button", { name: "اعتبارسنجی صدا" }).click();
    await page.locator('[data-audio-validation="complete"]').waitFor();
    const unchanged = await download(takeId);
    assert.deepEqual(Buffer.from(await unchanged.arrayBuffer()), webm);
    await record();
    await state("recording");
    await action("meeting-audio-cancel").click();
    await state("stopped");
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).readyState), "ended");
    await record();
    await state("recording");
    await action("workspace").click();
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).readyState), "ended");
    await action("meetings").click();
    await action("meeting-open-" + id).click();
    await record();
    await state("recording");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await state("stopped");
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).readyState), "ended");
    await page.evaluate(() => { delete document.hidden; });
    await record();
    await state("recording");
    await action("logout").click();
    await page.locator("#auth").waitFor();
    assert.equal(await page.evaluate(() => window.captureFixture.tracks.at(-1).readyState), "ended");
  } else {
    t.diagnostic("Chromium unavailable, so only the HTTP audio boundary ran.");
  }

  // Withdrawal rejects even previously admitted takes. Meeting deletion cascades both audio tables.
  db.exec("UPDATE meeting_audio SET lease=0 WHERE session IS NOT NULL; DELETE FROM meeting_audio WHERE state='interrupted' AND chunks=0");
  const candidate = (await (await audio(begin)).json()).id;
  assert.ok(candidate);
  assert.equal((await audio({ ...packet, id: candidate })).status, 200);
  assert.equal((await audio({ operation: "stop", id: candidate })).status, 200);
  const reviewBeforeWithdrawal = await post("meeting-pipeline", { ...transcription, sources: [candidate] }, owner);
  assert.equal(reviewBeforeWithdrawal.status, 200);
  const withdrawn = (await (await audio(begin)).json()).id;
  assert.ok(withdrawn);
  assert.equal((await audio({ ...packet, id: withdrawn })).status, 200);
  assert.ok((await (await post("meetings", { operation: "withdraw", id }, owner)).json()).meeting.withdrawn);
  const approval = (await reviewBeforeWithdrawal.json()).approval;
  assert.equal((await post("meeting-pipeline", { operation: "request", approval }, owner)).status, 409);
  assert.equal((await validate(candidate)).status, 404);
  assert.equal((await audio({ ...packet, id: withdrawn, seq: 1 })).status, 409);
  assert.equal((await audio(begin)).status, 409);
  assert.equal((await post("meetings", { operation: "delete", id }, owner)).status, 200);
  assert.equal(db.prepare("SELECT count(*) AS n FROM meeting_audio_chunks").get().n, 0);
  assert.equal((await validate(candidate)).status, 404);
  const expiring = (await (await post("meetings", details, owner)).json()).meeting.id;
  await post("meetings", { operation: "start", id: expiring, consent: true }, owner);
  const expiredTake = (await (await audio({ ...begin, id: expiring })).json()).id;
  assert.equal((await audio({ ...packet, id: expiredTake })).status, 200);
  assert.equal((await audio({ operation: "stop", id: expiredTake })).status, 200);
  db.prepare("UPDATE meetings SET expires=1 WHERE id=?").run(expiring);
  assert.equal((await post("meeting-pipeline", { operation: "validate_audio", id: expiring, take: expiredTake }, owner)).status, 404);
});
