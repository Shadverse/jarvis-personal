import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { measureParticles } from "./review-capture.mjs";

const state = await mkdtemp(join(tmpdir(), "jarvis-optics-"));
const listener = createServer().listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = "http://localhost:" + port;
const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
  env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state },
});
const exited = once(server, "exit");
let browser;
try {
  await Promise.race([once(server.stdout, "data"), exited.then(() => assert.fail("Local preview failed to start"))]);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  async function open(width, height, dpr, fallback) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: dpr, isMobile: width < 600,
      hasTouch: width < 600, reducedMotion: fallback ? "reduce" : "no-preference",
    });
    if (fallback) await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        return type.startsWith("webgl") ? null : getContext.call(this, type, ...options);
      };
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    await page.goto(origin + "/review");
    await page.locator('[data-action="review"]').click();
    const name = fallback ? "Canvas 2D relief" : "WebGL relief";
    const portrait = page.locator('.xvi-assistant .portrait[data-renderer="' + name + '"]');
    await portrait.waitFor();
    await page.evaluate(() => document.fonts.ready);
    return { context, page, portrait, errors };
  }
  const result = { chromium: browser.version(), profiles: [] };
  for (const [width, height, dpr, throttle] of [[1440, 900, 1, 1], [390, 844, 2, 4]]) {
    const { context, page, portrait, errors } = await open(width, height, dpr);
    const runs = [];
    for (let sample = 0; sample < 3; sample++)
      runs.push(await measureParticles(browser, page, throttle));
    const initial = Number(await portrait.getAttribute("data-frames"));
    await page.locator("#assistant-chat").evaluate(node => node.scrollIntoView());
    await page.waitForFunction(() => document.querySelector(".xvi-assistant .portrait").getBoundingClientRect().bottom < 0);
    await page.waitForTimeout(250);
    const offscreen = await portrait.getAttribute("data-frames");
    await page.waitForTimeout(400);
    assert.equal(await portrait.getAttribute("data-frames"), offscreen, "offscreen draws stopped");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(first => Number(document.querySelector(".xvi-assistant .portrait").dataset.frames) > first,
      Math.max(initial, Number(offscreen)));
    assert.deepEqual(errors, []);
    result.profiles.push({ width, height, dpr, throttle, offscreenSuspension: true, runs });
    await context.close();
  }
  const fallback = await open(390, 844, 2, true);
  const still = await fallback.portrait.getAttribute("data-frames");
  await fallback.page.waitForTimeout(400);
  assert.equal(await fallback.portrait.getAttribute("data-frames"), still, "reduced motion held the fallback image");
  assert.deepEqual(fallback.errors, []);
  result.fallback = { renderer: await fallback.portrait.getAttribute("data-renderer"),
    points: Number(await fallback.portrait.getAttribute("data-points")), reducedMotionStill: true };
  await fallback.context.close();
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  server.kill();
  await exited;
  await rm(state, { recursive: true, force: true });
}
