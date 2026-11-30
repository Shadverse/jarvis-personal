import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { addUser, openStore } from "../auth.mjs";
import { openActions } from "../actions.mjs";
import { openConversations } from "../conversations.mjs";
import { recordCompositor } from "./review-capture.mjs";

const focusEvidence = process.argv.includes("--focus-evidence");
const viewportFilter = process.argv.find((value) => value.startsWith("--viewports="))?.slice(12).split(",");
const output = resolve(process.argv[2] ?? "review/master-visual");
const state = await mkdtemp(join(tmpdir(), "jarvis-master-visual-"));
await mkdir(output, { recursive: true });
const password = randomUUID();
const account = "review-creator";
const projectName = "گزارش هفتگی";
const db = openStore(state);
await addUser(db, account, password, "creator");
await addUser(db, "review-member", randomUUID(), "member");
const owner = db.prepare("SELECT id FROM users WHERE name=?").get(account).id;
const actions = openActions(db);
const { project } = actions.execute(owner, { action: "project.create", input: { name: projectName } });
for (const title of ["آماده‌سازی خلاصهٔ تصمیم‌ها", "بازبینی سندهای پروژه"])
  actions.execute(owner, { action: "task.create", input: { projectId: project.id, title } });
openConversations(db).record(owner, "برای مرور هفتگی چه مواردی را آماده کنم؟", "خلاصهٔ تصمیم‌ها، وضعیت وظایف و برنامهٔ هفتهٔ بعد را مرور کنید.");
db.close();
const reservation = createServer().listen(0, "127.0.0.1");
await once(reservation, "listening");
const port = reservation.address().port;
await new Promise((done) => reservation.close(done));
const origin = "http://localhost:" + port;
const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
  env: {
    PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state,
    JARVIS_SESSION_ADMIN: account, JARVIS_MEDIA_LOCAL: "1",
    JARVIS_OCR_TESSDATA: process.env.JARVIS_OCR_TESSDATA ?? "/usr/share/tesseract-ocr/5/tessdata",
    JARVIS_DOCUMENT_PYTHON: process.env.JARVIS_DOCUMENT_PYTHON ?? "/usr/bin/python3",
  },
});
const exited = once(server, "exit");
let browser;
const media = [["clip.mp4", "color=0x10144f:s=160x120:r=12:d=1"], ["tone.wav", "sine=frequency=440:duration=1"]];
let skill;

try {
  await Promise.race([once(server.stdout, "data"), exited.then(() => assert.fail("Server quit"))]);
  for (const [name, filter] of media) {
    const options = name.endsWith(".mp4") ? ["-c:v", "libx264", "-threads", "1"] : [];
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", filter, ...options, join(state, name)]);
  }
  const image = join(state, "synthetic-invoice.png");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=white:s=960x360",
    "-vf", "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text=SYNTHETIC INVOICE 0125:fontcolor=black:fontsize=54:x=45:y=45",
    "-frames:v", "1", "-threads", "1", image]);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  async function open(width, height, dpr, reducedMotion = "reduce") {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: width < 700, hasTouch: width < 800,
      deviceScaleFactor: dpr, reducedMotion,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    return { page, context, errors };
  }
  async function capture(page, dir, name, selector) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => Array.from(document.querySelectorAll(".dna-room img,.xvi-environment"))
      .every((image) => image.complete && image.naturalWidth));
    if (selector) {
      const content = page.locator(selector).first();
      await content.waitFor();
      await content.evaluate((element) => {
        element.scrollIntoView({ block: "start" });
        const header = document.querySelector(".dna-topline");
        const inset = header && getComputedStyle(header).position === "sticky" ? header.clientHeight : 0;
        window.scrollBy(0, -(inset + 12));
      });
    } else await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await page.locator("html").getAttribute("dir"), "rtl", name);
    const { width, scrollWidth } = await page.evaluate(() => ({
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.ok(scrollWidth <= width + 1, name + " horizontal overflow " + scrollWidth + "/" + width);
    assert.ok(await page.evaluate(() => document.fonts.check("16px Vazir")), name);
    await page.screenshot({ path: join(dir, name + ".png"), animations: "disabled", timeout: 30000 });
    process.stdout.write(name + " ");
  }
  async function action(page, id, selector = "") {
    await page.locator(selector + '[data-action="' + id + '"]:visible').first().click();
  }
  async function navigate(page, id) {
    if (await page.locator(".mobilemenu").isVisible()) await page.locator(".mobilemenu").click();
    await action(page, id, "#product-navigation nav ");
  }
  async function signedIn(page) {
    await page.goto(origin + "/login");
    await page.locator("#auth [name=name]").fill(account);
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator(".xvi-assistant").waitFor();
    const session = await (await page.request.get(origin + "/api/session")).json();
    return async (route, data) => {
      const response = await page.request.post(origin + "/api/" + route, {
        data, headers: { Origin: origin, "X-CSRF-Token": session.csrf },
      });
      assert.ok(response.ok(), route + " " + response.status());
      return response.json();
    };
  }

  async function captureOcr(page, shot) {
    const invoice = page.locator("#results .work-row").filter({ hasText: "صورت حساب آزمایشی.png" });
    await invoice.locator('[data-action^="document-view-"]').click();
    const ocr = page.locator("#document-ocr");
    await ocr.waitFor();
    await ocr.locator("[name=language]").selectOption("eng");
    await ocr.locator("[type=submit]").click();
    await page.getByText(/SYNTHETIC INVOICE 0125/).first().waitFor();
    await shot("16b-ocr", "#document-ocr");
  }

  if (!process.argv.includes("--motion-only")) for (const [type, width, height, dpr] of [
    ["desktop", 1440, 900, 1], ["mobile", 390, 844, 2], ["tablet", 768, 1024, 1],
  ]) {
    if (viewportFilter && !viewportFilter.includes(type)) continue;
    const parent = join(output, type);
    await mkdir(parent, { recursive: true });
    const { page, context, errors } = await open(width, height, dpr);
    const shot = (name, selector) => capture(page, parent, name, selector);
    if (focusEvidence && type === "tablet") {
      await context.close();
      continue;
    }
    if (!focusEvidence) {
      await page.goto(origin + "/?lang=fa");
      await page.locator(".guest-hero").waitFor();
      await shot("01-discovery");
      await action(page, "guest-signin", ".top ");
      await shot("02-contextual-auth", "#guest-auth");
      await page.keyboard.press("Escape");
      await page.goto(origin + "/login");
      await shot("03-persian-gate");
      await action(page, "activation");
      await shot("04-activate");
      await action(page, "auth-back");
      await action(page, "recovery");
      await shot("05-recovery");
    }

    const post = await signedIn(page);
    const business = await post("business", { operation:"create", name:"سازمان آزمایشی " + type, currency:"IRR" });
    for (const [days, income, expense] of [[0,7800000,3400000],[1,5400000,4200000],[2,6300000,3900000],[3,4200000,2300000],[5,3700000,2000000],[8,21000000,11000000]]) {
      const date = new Date(Date.now()-days*86400000).toISOString().slice(0,10);
      for (const [kind, amount] of [["income",income],["expense",expense]])
        await post("business",{ operation:"entry",org:business.id,kind,date,amount:String(amount),title:"ثبت آزمایشی" });
    }
    process.stdout.write(type + ":authenticated ");
    if (!skill) {
      const preference = "گزارش هفتگی را با خلاصهٔ تصمیم‌ها آغاز کن";
      await post("memory", { operation: "add", text: preference, kind: "preference", contextAllowed: true });
      const { evidence: [source] } = await post("personal-skills", { operation: "discover", query: "گزارش هفتگی" });
      const authored = await post("personal-skills", { operation: "generate", title: "آماده‌سازی گزارش هفتگی",
        recipe: "style", evidence: [{ kind: source.kind, id: source.id, revision: source.revision }] });
      skill = authored.skill.id;
      await post("personal-skills", { operation: "approve", id: skill, expected: 1 });
      const documents = [["صورت حساب آزمایشی.png", image], ["کلیپ آزمایشی.mp4", join(state, media[0][0])],
        ["صدای آزمایشی.wav", join(state, media[1][0])]];
      for (const [name, path] of documents) {
        await post("documents", { operation: "add", name, content: (await readFile(path)).toString("base64") });
      }
      await post("meetings", { operation: "create", title: "مرور برنامهٔ هفته", mode: "observer",
        project: project.id, participants: 1, retention: 7 });
    }
    if (focusEvidence) {
      await navigate(page, "voice");
      await page.locator('.cinematic-voice .portrait[data-renderer="WebGL relief"]').waitFor();
      await shot("09-voice");
      await navigate(page, "workspace");
      await navigate(page, "tab-files");
      await captureOcr(page, shot);
      assert.deepEqual(errors, []);
      await context.close();
      continue;
    }
    const portrait = page.locator('.xvi-assistant .portrait[data-renderer="WebGL relief"]');
    await portrait.waitFor();
    await shot("06-assistant");
    if (type === "desktop" && process.argv.includes("--details")) {
      await portrait.screenshot({ path: join(output, "face-detail.png"), animations: "disabled" });
      await page.locator(".xvi-dock").screenshot({ path: join(output, "crystal-icons-detail.png"), animations: "disabled" });
    }
    if (type !== "desktop") {
      await action(page, "menu", ".xvi-top ");
      await shot("07-navigation");
      await page.keyboard.press("Escape");
    }
    if (type === "tablet") {
      await navigate(page, "studio");
      await page.locator("#studio-job-view").waitFor();
      await shot("17-studio");
      await navigate(page, "admin");
      await page.locator("#admin-overview").waitFor();
      await shot("25-creator");
      assert.deepEqual(errors, []);
      await context.close();
      process.stdout.write("\n");
      continue;
    }
    await action(page, "assistant-chat", ".xvi-top ");
    await page.locator(".turn.assistant").waitFor();
    await shot("08-chat-history", "#assistant-chat");
    await navigate(page, "voice");
    await page.locator('.cinematic-voice .portrait[data-renderer="WebGL relief"]').waitFor();
    await shot("09-voice");
    await navigate(page, "workspace");
    await shot("10-workspace");
    await navigate(page,"business");
    await page.locator("#business-context > summary").click();
    await page.locator("#business-pick select[name=org]").selectOption(business.id);
    await page.locator(".business-chart").waitFor();
    await page.locator("#business-context > summary").click();
    await shot("33-business");
    await navigate(page,"tab-gallery");
    await shot("34-gallery");
    await navigate(page,"tab-history");
    await shot("35-workspace-history");

    await navigate(page, "workspace");
    await page.locator("#results").getByText(projectName, { exact: true }).waitFor();
    await shot("11-projects");
    await action(page, "project-tasks-0");
    await page.locator("#task-title").waitFor();
    await shot("12-tasks", "#task-title");
    await page.locator('[data-action^="reminder-edit-"]').first().click();
    await shot("13-reminders", "#reminder-due");
    await navigate(page, "tab-memory");
    await page.locator("#project-filter").selectOption("");
    await page.getByText("گزارش هفتگی را با خلاصهٔ تصمیم‌ها آغاز کن", { exact: true }).waitFor();
    await shot("14-memory");
    await navigate(page, "tab-skills");
    await action(page, "personal-open-" + skill);
    await shot("15-private-skills");
    await navigate(page, "tab-files");
    await page.locator("#project-filter").selectOption("");
    await page.getByText("صورت حساب آزمایشی.png", { exact: true }).first().waitFor();
    await shot("16-documents");
    await captureOcr(page, shot);
    await navigate(page, "studio");
    await page.locator("#studio-job-view").waitFor();
    await shot("17-studio");
    for (const [index, kind] of ["image", "video", "audio"].entries()) {
      const form = page.locator('[data-media-edit="' + kind + '.edit"]');
      await form.evaluate((element) => { element.closest("details").open = true; });
      await shot((18 + index) + "-" + kind + "-editor", '[data-media-edit="' + kind + '.edit"]');
      await form.evaluate((element) => { element.closest("details").open = false; });
    }
    await navigate(page, "research");
    await shot("21-research");
    await navigate(page, "meetings");
    await page.locator('[data-action^="meeting-open-"]').first().click();
    await shot("22-meetings", "#meeting-start");
    await navigate(page, "vision");
    await shot("23-vision");
    await navigate(page, "plans");
    await shot("24-plans");
    await navigate(page, "admin");
    await page.locator("#admin-overview").waitFor();
    await shot("25-creator");
    await shot("26-customers", "#admin-users");
    await shot("27-models", "#admin-models");
    await shot("28-guardian", "#admin-security");
    await shot("29-reports", "#admin-reports");
    await navigate(page, "monitor");
    await shot("30-settings");
    await shot("31-instruments", "#scope");
    await navigate(page, "guide");
    await shot("32-guide");
    assert.deepEqual(errors, [], type + " browser errors");
    await context.close();
    process.stdout.write("\n");
  }

  if (!process.argv.includes("--stills-only") && !focusEvidence) {
    const { page, context, errors } = await open(720, 845, 1, "no-preference");
    await page.goto(origin + "/review");
    await action(page, "review");
    const portrait = page.locator('.xvi-assistant .portrait[data-renderer="WebGL relief"]');
    await portrait.waitFor();
    const recording = await recordCompositor(page, join(output, "identity-motion.mp4"), async () => {
      const modes = page.locator(".voice-review-modes");
      for (const state of ["idle", "listening", "thinking", "speaking"]) {
        await modes.evaluate((element) => { element.open = true; });
        await modes.locator('[data-action="demo-' + state + '"]').evaluate((control) => control.click());
        await modes.evaluate((element) => { element.open = false; });
        assert.equal(await portrait.getAttribute("data-state"), state);
        await page.waitForTimeout(1500);
      }
      await action(page, "sample", ".xvi-assistant ");
      await page.waitForFunction(() => Number(document.querySelector(".xvi-assistant .portrait")?.dataset.amplitude) > .01);
      await page.waitForTimeout(1300);
    });
    console.log(recording);
    assert.deepEqual(errors, []);
    await context.close();

    const transitions = await open(390, 844, 1, "no-preference");
    await signedIn(transitions.page);
    const result = await recordCompositor(transitions.page, join(output, "mobile-transitions.mp4"), async () => {
      for (const route of ["workspace", "studio", "monitor", "main"]) {
        await transitions.page.locator(".mobilemenu").click();
        await transitions.page.waitForTimeout(700);
        await action(transitions.page, route, "#product-navigation nav ");
        await transitions.page.waitForTimeout(1350);
      }
    });
    console.log(result);
    assert.deepEqual(transitions.errors, []);
    await transitions.context.close();
  }
} finally {
  await browser?.close();
  server.kill();
  await exited;
  await rm(state, { recursive: true, force: true });
}
