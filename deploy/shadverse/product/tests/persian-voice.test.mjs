import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, openStore } from "../auth.mjs";

const chrome = process.env.CHROMIUM || "/usr/bin/chromium";
test(
  "the Creator voice screen uses local Persian speech through the authenticated chat route",
  { skip: !existsSync(chrome), timeout: 28000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "jarvis-persian-voice-"));
    const token = randomBytes(32).toString("hex");
    const file = join(dir, "token");
    const password = randomUUID();
    await writeFile(file, token, { mode: 0o600 });
    const db = openStore(dir);
    await addUser(db, "creator", password, "creator");
    db.close();
    const requests = [];
    let canceled = false, finishInitial;
    let failNext = false;
    const gateway = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks));
      requests.push({ input: body.input, auth: req.headers.authorization, stream: body.stream });
      if (failNext) {
        failNext = false;
        res.writeHead(502).end();
        return;
      }
      if (body.input === "لغو") {
        res.once("close", () => {
          canceled = true;
        });
        return;
      }
      res.setHeader("Content-Type", "text/event-stream");
      const emit = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      emit("response.output_text.delta", { delta: "درود " });
      if (requests.length === 1) await new Promise((resolve) => { finishInitial = resolve; });
      emit("response.completed", { response: { status: "completed", output: [
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "درود از جارویس" }] },
      ] } });
      res.end();
    }).listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const reserve = createServer().listen(0, "127.0.0.1");
    await once(reserve, "listening");
    const port = reserve.address().port;
    await new Promise((resolve) => reserve.close(resolve));
    const origin = "http://localhost:" + port;
    const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
      env: {
        ...process.env,
        PORT: String(port),
        JARVIS_ORIGIN: origin,
        JARVIS_STATE: dir,
        JARVIS_GATEWAY_CREATOR: "creator",
        JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY: "1",
        JARVIS_GATEWAY_TOKEN_FILE: file,
        JARVIS_GATEWAY_PORT: String(gateway.address().port),
      },
    });
    const exit = once(server, "exit");
    t.after(async () => {
      server.kill();
      await exit;
      await new Promise((resolve) => gateway.close(resolve));
      await rm(dir, { recursive: true, force: true });
    });
    await Promise.race([
      once(server.stdout, "data"),
      exit.then(() => assert.fail("App failed to start")),
    ]);
    const require = createRequire(import.meta.url);
    const { chromium } = require("playwright");
    const browser = await chromium.launch({
      executablePath: chrome,
      args: ["--enable-unsafe-swiftshader"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(4500);
    page.on("pageerror", (error) => console.error(error.message));
    await page.addInitScript(() => {
      window.speechFixture = { transcript: "سلام", status: "available", spoken: [], starts: 0, stops: 0, canceled: 0 };
      navigator.mediaDevices.getUserMedia = async () => {
        if (window.speechFixture.captureDenied) throw new DOMException("Denied", "NotAllowedError");
        window.speechFixture.probing = true;
        const track = { stop() { window.speechFixture.probing = false; } };
        return { getAudioTracks: () => [track], getTracks: () => [track] };
      };
      Object.defineProperty(navigator.permissions, "query", {
        value: async ({ name }) => {
          if (name !== "microphone") throw Error("Unexpected permission query");
          return { state: "denied" };
        },
      });
      window.SpeechRecognition = class {
        processLocally = false;
        static async available({ langs, processLocally }) {
          if (langs[0] !== "fa-IR" || !processLocally) throw Error("Remote recognition attempted");
          return window.speechFixture.status;
        }
        start() {
          if (window.speechFixture.probing || !this.processLocally || this.lang !== "fa-IR")
            throw Error("Remote recognition attempted");
          window.speechFixture.starts++;
          if (window.speechFixture.error) {
            this.onerror({ error: window.speechFixture.error });
            return;
          }
          const transcript = window.speechFixture.next
            ? window.speechFixture.next.shift()
            : window.speechFixture.transcript;
          if (!transcript) return;
          this.transcript = transcript;
          this.onspeechend();
        }
        stop() {
          window.speechFixture.stops++;
          this.onresult({ results: [Object.assign([{ transcript: this.transcript }], { isFinal: true })] });
        }
        abort() {}
      };
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => [
            { lang: "fa-IR", localService: false },
            ...(window.speechFixture.remoteOnly ? [] : [{ lang: "fa-IR", localService: true }]),
          ],
          speak(utterance) {
            window.speechFixture.spoken.push([utterance.text, utterance.voice.localService]);
            utterance.onstart();
            if (!window.speechFixture.hold) queueMicrotask(() => utterance.onend?.());
          },
          cancel() { window.speechFixture.canceled++; },
        },
      });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    });
    await page.goto(origin + "/login");
    await page.locator('#auth [name="name"]').fill("creator");
    await page.locator('#auth [name="password"]').fill(password);
    await page.locator('#auth button[type="submit"]').click();
    await page.locator(".xvi-assistant").waitFor();
    const sessionInfo = await page.evaluate(async () => (await fetch("/api/session")).json());
    assert.equal(sessionInfo.duplexVoice, undefined);
    await page.locator('.xvi-assistant [data-action="mic"]').click();
    await page.locator("#audio-status").filter({ hasText: /صدای طبیعی جارویس برای این نشست فعال نیست/u }).waitFor();
    assert.equal(await page.evaluate(() => window.speechFixture.starts), 0);
    assert.equal(requests.length, 0);
    await page.locator('[data-action="voice-readiness"]').click();
    await page.waitForFunction(() => /بازشناسی محلی.*موجود.*صدای محلی.*موجود/su.test(
      document.querySelector("#voice-readiness")?.textContent ?? ""));
    await page.getByText("راهنمای آمادگی Safari در iPhone", { exact: true }).click();
    assert.match(await page.locator("#voice-microphone-capability").textContent(), /مسدود است/);
    assert.ok(await page.locator("#voice-camera-capability").isVisible());
    assert.ok(await page.locator("#voice-screen-capability").isVisible());
    assert.ok(await page.getByText(/آزمون واقعی روی دستگاه نیاز دارد/u).isVisible());
    assert.equal(await page.evaluate(() => window.speechFixture.starts), 0);
    assert.equal(requests.length, 0);
    await page.evaluate(() => { window.speechFixture.status = "unavailable"; window.speechFixture.remoteOnly = true; });
    await page.locator('[data-action="voice-readiness"]').click();
    await page.waitForFunction(() => /بازشناسی محلی.*تأیید نشد.*صدای محلی.*تأیید نشد/su.test(
      document.querySelector("#voice-readiness")?.textContent ?? ""));
    await page.evaluate(() => { window.speechFixture.status = "available"; window.speechFixture.remoteOnly = false; });
    const mic = page.locator('[data-action="voice-device-turn"]');
    await page.locator('[data-action="voice-device-playback"]').click();
    await mic.click();
    await page.getByText("درود", { exact: true }).waitFor();
    assert.equal(await page.locator("#voice-transcript").textContent(), "سلام");
    assert.equal(await page.evaluate(() => window.speechFixture.spoken.length), 0);
    finishInitial();
    await page.waitForFunction(() => window.speechFixture.spoken.length === 1);
    assert.deepEqual(await page.evaluate(() => window.speechFixture.spoken), [
      ["درود از جارویس", true],
    ]);
    assert.deepEqual(requests, [{ input: "سلام", auth: "Bearer " + token, stream: true }]);
    assert.equal(await page.evaluate(() => window.speechFixture.stops), 1);
    await page.locator('nav [data-action="monitor"]').click();
    for (const key of ["speechEndMs", "transcriptionMs", "finalizationMs", "firstTextMs", "firstPlaybackMs", "totalMs"])
      assert.match(await page.locator(`[data-voice-metric="${key}"]`).textContent(), /^\d+$/u);
    await page.locator('nav [data-action="voice"]').click();

    await page.evaluate(() => {
      window.speechFixture.transcript = "لغو";
    });
    await mic.click();
    await page.locator('.voice-stage[data-state="thinking"]').waitFor();
    await new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        if (requests.length === 2) {
          clearInterval(timer);
          clearTimeout(deadline);
          resolve();
        }
      }, 10);
      const deadline = setTimeout(() => {
        clearInterval(timer);
        reject(Error("Gateway did not see the cancel fixture request"));
      }, 2000);
    });
    await mic.click();
    await page.locator('.voice-stage[data-state="paused"]').waitFor();

    await page.evaluate(() => {
      window.speechFixture.status = "unavailable";
    });
    await mic.click();
    await page
      .getByText("بازشناسی فارسی روی دستگاه در دسترس نیست. از گفت‌وگوی متنی استفاده کنید.")
      .waitFor();
    assert.equal(await page.evaluate(() => window.speechFixture.starts), 2);
    assert.equal(requests.length, 2);
    assert.equal(canceled, true);
    await page.locator('.voice-dock [data-action="main"]').click();
    await page.locator(".turn.assistant").getByText("درود از جارویس").waitFor();
    await page.reload();
    await page.locator(".turn.assistant").getByText("درود از جارویس").waitFor();
    assert.equal(await page.locator(".turn.human").count(), 1);
    assert.equal(await page.locator(".turn.human p").textContent(), "سلام");
    await page.locator('nav [data-action="voice"]').click();
    await page.evaluate(() => {
      window.speechFixture.next = ["نوبت اول", "نوبت دوم"];
    });
    await page.locator('[data-action="mic-continuous"]').click();
    await page.waitForFunction(() => window.speechFixture.starts === 3);
    assert.deepEqual(
      requests.slice(2).map(({ input }) => input),
      ["نوبت اول", "نوبت دوم"],
    );
    await page.locator('[data-action="mic-continuous"]').click();
    await page.locator('.voice-stage[data-state="paused"]').waitFor();
    await page.evaluate(() => {
      window.speechFixture.next = null;
      window.speechFixture.transcript = "توقف پخش";
      window.speechFixture.hold = true;
    });
    await mic.click();
    await page.locator('.voice-stage[data-state="speaking"]').waitFor();
    await mic.click();
    await page.locator('.voice-stage[data-state="paused"]').waitFor();
    assert.equal(await page.evaluate(() => window.speechFixture.canceled), 1);
    await page.locator('nav [data-action="monitor"]').click();
    assert.match(await page.locator('[data-voice-metric="interruptMs"]').textContent(), /^\d+$/u);
    await page.locator('nav [data-action="voice"]').click();
    const dispatches = requests.length;
    await page.evaluate(() => { window.speechFixture.error = "not-allowed"; });
    await mic.click();
    await page.getByText(/دسترسی میکروفون رد شد/u).waitFor();
    await page.evaluate(() => { window.speechFixture.error = "audio-capture"; });
    await mic.click();
    await page.getByText(/میکروفون در دسترس نیست/u).waitFor();
    assert.equal(requests.length, dispatches);
    const previousSpoken = await page.evaluate(() => window.speechFixture.spoken.length);
    await page.evaluate(() => {
      Object.assign(window.speechFixture, { error: null, hold: false, remoteOnly: true, transcript: "تلاش دوباره" });
    });
    failNext = true;
    await mic.click();
    await page.locator('.voice-stage[data-state="disconnected"]').waitFor();
    const count = await page.evaluate(() => window.speechFixture.starts);
    await page.locator('[data-action="voice-retry-transcript"]').click();
    await page.getByText(/پخش فارسی در دسترس نیست/u).waitFor();
    assert.equal(await page.evaluate(() => window.speechFixture.starts), count);
    assert.equal(await page.evaluate(() => window.speechFixture.spoken.length), previousSpoken);
    assert.deepEqual(requests.slice(dispatches).map(({ input }) => input), ["تلاش دوباره", "تلاش دوباره"]);
    await page.evaluate(() => { window.speechFixture.transcript = "پرسش برای تصویر"; });
    await page.locator('[data-action="voice-dictate"]').click();
    await page.getByText(/متن برای بازبینی آماده است/u).waitFor();
    assert.equal(requests.length, dispatches + 2);
    await page.locator('[data-action="voice-use-image"]').click();
    assert.equal(await page.locator("#vision-question").inputValue(), "پرسش برای تصویر");
    assert.ok(await page.locator('[data-action="vision-ask"]').isDisabled());
    assert.equal(requests.length, dispatches + 2);
    await page.locator('nav [data-action="voice"]').click();
    const adaptive = "از اصلاحاتی که روی کارها انجام داده‌ام، مهارت جدید بساز.";
    await page.evaluate((text) => { window.speechFixture.transcript = text; }, adaptive);
    await mic.click();
    await page.locator("#adaptive-request").waitFor();
    assert.equal(await page.locator('#adaptive-request [name=request]').inputValue(), adaptive);
    assert.equal(requests.length, dispatches + 2);
    await page.locator('nav [data-action="business"]').click();
    await page.locator("#business-draft").fill("خلاصهٔ عملیاتی");
    await page.locator("#business-command button[type=submit]").click();
    await page.locator("#stream-reply").getByText("درود از جارویس").waitFor();
    assert.equal(requests.at(-1).input,"خلاصهٔ عملیاتی");
    await page.evaluate(() => { window.speechFixture.transcript = "پرسش صوتی کسب‌وکار"; });
    await page.locator('.business-command [data-action="mic"]').click();
    await page.locator("#voice-reply").filter({hasText:"درود از جارویس"}).waitFor();
    assert.equal(requests.at(-1).input,"پرسش صوتی کسب‌وکار");
    await page.locator('nav [data-action="voice"]').click();
    await page.evaluate(() => {
      Object.assign(window.speechFixture, { captureDenied: true });
      window.SpeechRecognition = undefined;
      Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) Safari/605.1" });
      Object.defineProperty(navigator, "standalone", { value: true });
      window.webkitSpeechRecognition = class {
        start() {
          if (window.speechFixture.probing || this.lang !== "fa-IR") throw Error("Input was not handed off.");
          queueMicrotask(() => this.onresult?.({ results: [Object.assign([{ transcript: "گفتار سافاری" }], { isFinal: true })] }));
        }
        abort() {}
      };
    });
    await page.locator('nav [data-action="main"]').click();
    await page.locator('nav [data-action="voice"]').click();
    const countBefore = requests.length;
    page.once("dialog", dialog => dialog.accept());
    await mic.click();
    await page.getByText(/دسترسی میکروفون رد شد/u).waitFor();
    assert.equal(requests.length, countBefore);
    await page.locator("#voice-keyboard").getByText(/تنظیمات ← عمومی ← صفحه‌کلید/u).waitFor();
    await page.locator("#voice-keyboard-text").fill("متن دیکته‌شده");
    await page.locator("#voice-keyboard button[type=submit]").click();
    await page.locator("#voice-reply").filter({ hasText: "درود از جارویس" }).waitFor();
    assert.equal(requests.at(-1).input, "متن دیکته‌شده");
    await page.evaluate(() => { window.speechFixture.captureDenied = false; });
    page.once("dialog", dialog => dialog.accept());
    await mic.click();
    await page.locator("#voice-transcript").filter({ hasText: "گفتار سافاری" }).waitFor();
    await page.locator("#voice-reply").filter({ hasText: "درود از جارویس" }).waitFor();
    assert.equal(requests.at(-1).input, "گفتار سافاری");
    await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: undefined }));
    await page.locator('nav [data-action="voice"]').click();
    assert.ok(await page.locator('[data-action="mic"]').isDisabled());
    assert.equal(await page.locator('[data-action="sample"]').count(), 0);
  },
);
