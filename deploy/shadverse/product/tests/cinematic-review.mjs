import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { addUser, openStore } from "../auth.mjs";
import { openActions } from "../actions.mjs";
import { openConversations } from "../conversations.mjs";

const output = resolve(process.argv[2] ?? "review/cinematic-local");
await mkdir(output, { recursive: true });
const state = await mkdtemp(join(tmpdir(), "jarvis-cinematic-"));
const password = randomUUID();
const db = openStore(state);
await addUser(db, "review-creator", password, "creator");
const owner = db.prepare("SELECT id FROM users WHERE name='review-creator'").get().id;
const actions = openActions(db);
for (const name of ["گزارش پژوهش هفتگی", "آماده‌سازی جلسهٔ پروژه"]) {
  const { project } = actions.execute(owner, { action: "project.create", input: { name } });
  actions.execute(owner, { action: "task.create", input: { projectId: project.id, title: "مرور نکات و تنظیم برنامه" } });
  const finished = actions.execute(owner, { action: "task.create", input: { projectId: project.id, title: "جمع‌آوری منابع" } });
  actions.execute(owner, { action: "task.setCompleted", input: { projectId: project.id, taskId: finished.tasks.find(
    (task) => task.title === "جمع‌آوری منابع").id, completed: true } });
}
const conversations = openConversations(db);
conversations.record(owner, "برای جلسهٔ مرور پروژه چه چیزهایی آماده کنیم؟",
  "دستور جلسه، آخرین وضعیت وظایف و تصمیم‌هایی را که نیاز به پیگیری دارند آماده کنید.");
conversations.record(owner, "سرفصل‌های گزارش هفتگی را هم فهرست کن.",
  "پیشرفت هفته، موانع، تصمیم‌ها و برنامهٔ هفتهٔ آینده.");
db.close();
const reservation = createServer().listen(0, "127.0.0.1");
await once(reservation, "listening");
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const server = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
  env: { PATH: process.env.PATH, PORT: String(port), JARVIS_STATE: state, JARVIS_SESSION_ADMIN: "review-creator",
    JARVIS_ORIGIN: "http://localhost:" + port },
});
const stopped = once(server, "exit");
const origin = "http://localhost:" + port;
const evidence = [];
let browser;
const files = [];
try {
  await Promise.race([once(server.stdout, "data"), stopped.then(() => { throw Error("Product failed to start"); })]);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  async function load(width, height, reducedMotion = "reduce") {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 721, hasTouch: width < 721,
      deviceScaleFactor: 1, reducedMotion });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    return { context, page, errors };
  }
  async function clean(page, label) {
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("html").getAttribute("dir"), "rtl", label);
    assert.ok(await page.evaluate(() => document.fonts.check("16px Vazir")), label);
    const fit = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    assert.equal(fit[0], fit[1], label);
  }
  async function snapshot(page, name, fullPage = false) {
    await clean(page, name);
    await page.screenshot({ path: join(output, name + ".png"), fullPage, animations: "disabled" });
    files.push(name + ".png");
  }
  async function navigate(page, id) {
    if (await page.locator(".mobilemenu").isVisible()) await page.locator(".mobilemenu").click();
    await page.locator('nav [data-action="' + id + '"]').click();
  }
  async function login(page) {
    await page.goto(origin + "/login");
    await page.locator("#auth [name=name]").fill("review-creator");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator("#draft").waitFor();
  }
  for (const [width, height] of [[1440, 900], [768, 950], [390, 844], [375, 812], [320, 740]]) {
    const { context, page, errors } = await load(width, height);
    await page.goto(origin);
    await page.locator(".guest-hero").waitFor();
    await clean(page, width + " guest");
    if (width === 1440) await snapshot(page, "01-guest");
    await page.locator('[data-action="guest-tile-projects"]').click();
    await page.locator(".guest-hero").getByRole("heading", { name: /پروژه/ }).waitFor();
    await page.locator('[data-action="guest-continue"]').click();
    await page.locator("#guest-auth").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#guest-auth").waitFor({ state: "detached" });
    await page.goto(origin + "/login");
    await clean(page, width + " login");
    if (width === 1440) await snapshot(page, "02-persian-gate");
    if (width === 390) await snapshot(page, "10-mobile-login");
    await login(page);
    await page.locator(".turn.assistant").last().waitFor();
    await page.locator("#draft").fill("برای جلسهٔ آینده یک دستور کار کوتاه آماده کن. SHADVERSE 2026");
    const direction = await page.locator("#draft").evaluate((node) => getComputedStyle(node).direction);
    assert.equal(direction, "rtl");
    await clean(page, width + " assistant");
    await page.locator(".orbit-chat-canvas").waitFor();
    assert.equal(await page.locator(".orbit-conversations").count(), 1);
    if (width === 1440) {
      assert.equal(await page.locator(".orbit-shell .rail").evaluate((rail) => rail.getBoundingClientRect().width), 72);
      await snapshot(page, "03-assistant");
    }
    if (width === 390) {
      const dock = await page.locator(".orbit-shell .rail").boundingBox();
      assert.ok(dock && dock.y + dock.height >= height - 18, "mobile dock remains at the viewport bottom");
      await snapshot(page, "09-mobile-assistant");
      await page.locator(".mobilemenu").click();
      await snapshot(page, "11-mobile-navigation");
      await page.locator(".drawerclose").click();
    }
    await navigate(page, "plans");
    await page.locator(".plan-overview").waitFor();
    assert.equal(await page.locator(".plan-tile").count(), 3);
    await clean(page, width + " plans");
    if (width === 1440) await snapshot(page, "08-plans", true);
    if (width === 1440) {
      await navigate(page, "voice");
      await page.locator('.portrait[data-renderer="WebGL2"]').waitFor();
      await snapshot(page, "04-voice");
      await navigate(page, "vision");
      const probe = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 640; canvas.height = 360;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#161f36"; ctx.fillRect(0, 0, 640, 360);
        ctx.fillStyle = "#aceafb"; ctx.font = "bold 34px sans-serif"; ctx.fillText("SYNTHETIC FRAME", 70, 101);
        ctx.fillStyle = "#8d7bea"; ctx.fillRect(70, 146, 440, 12);
        ctx.fillStyle = "#62afd6"; ctx.fillRect(70, 192, 330, 12);
        ctx.fillStyle = "#bacaff"; ctx.fillRect(70, 238, 370, 12);
        return canvas.toDataURL().split(",")[1];
      });
      await page.locator("#vision-file").setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: Buffer.from(probe, "base64") });
      await page.locator("[data-vision-state=selected]").waitFor();
      await snapshot(page, "05-vision");
      await navigate(page, "workspace");
      await page.locator('[data-action="tab-projects"]').click();
      await page.locator("#results").getByText("گزارش پژوهش هفتگی", { exact: true }).waitFor();
      await page.locator('[data-action^="project-tasks-"]').first().click();
      await page.locator(".orbit-kanban-lane").last().getByText("جمع‌آوری منابع").waitFor();
      await snapshot(page, "06-workspace");
      await navigate(page, "admin");
      await page.locator(".nexus-stat").first().waitFor();
      await snapshot(page, "07-creator");
    }
    if (width === 390) {
      await navigate(page, "admin");
      await page.locator(".nexus-account-table").waitFor();
      await snapshot(page, "12-mobile-creator");
    }
    assert.deepEqual(errors, [], width + " browser errors");
    evidence.push(width + "px guest, Persian Gate, contextual dialog, assistant and plan comparison");
    await context.close();
  }

  const motion = await load(1024, 820, "no-preference");
  await motion.context.grantPermissions(["microphone"], { origin });
  await motion.page.goto(origin + "/review");
  await motion.page.locator("[data-action=review]").click();
  await navigate(motion.page, "voice");
  const portrait = motion.page.locator(".portrait");
  await portrait.locator("canvas").waitFor();
  const first = await portrait.locator("canvas").screenshot();
  // The visual review uses state demonstrations and the existing audio sample.
  for (const name of ["listening", "thinking", "speaking", "idle"]) {
    await motion.page.locator("[data-action=demo-" + name + "]").click();
    await portrait.locator("canvas").waitFor();
    assert.equal(await portrait.getAttribute("data-state"), name);
  }
  assert.notDeepEqual(first, await portrait.locator("canvas").screenshot());
  await motion.page.locator("[data-action=sample]").click();
  await motion.page.waitForFunction(() => Number(document.querySelector(".portrait")?.dataset.amplitude) > .005);
  evidence.push("WebGL point sprites, four state controls, independent drift and reactive sample amplitude");
  await motion.context.close();

  const fallback = await load(390, 844);
  await fallback.page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return kind === "webgl2" ? null : getContext.call(this, kind, ...options);
    };
  });
  await fallback.page.goto(origin + "/review");
  await fallback.page.locator("[data-action=review]").click();
  await navigate(fallback.page, "voice");
  await fallback.page.locator('.portrait[data-renderer="Canvas 2D"]').waitFor();
  await clean(fallback.page, "fallback");
  evidence.push("Canvas 2D fallback and reduced-motion mobile layout");
  await fallback.context.close();
  await writeFile(join(output, "verification.json"), JSON.stringify({ files, evidence }, null, 2));
  console.log(evidence.join("\n"));
} finally {
  await browser?.close();
  server.kill();
  await stopped;
  await rm(state, { recursive: true, force: true });
}
