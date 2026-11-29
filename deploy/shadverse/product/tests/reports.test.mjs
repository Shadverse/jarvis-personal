import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";
import { openConversations } from "../conversations.mjs";
import { reportCsv, reportPeriod } from "../reports.mjs";

test("strict UTC report periods reject invalid, future and excessive date ranges", () => {
  const now = Date.parse("2026-07-06T13:14:15Z");
  const period = (params) => reportPeriod(new URLSearchParams(params), now);
  assert.equal(period({ period: "week" }).from, "2026-06-30");
  assert.equal(period({ period: "month" }).to, "2026-07-06");
  assert.equal(period({ period: "custom", from: "2026-02-30", to: "2026-07-06" }), null);
  assert.equal(period({ period: "custom", from: "2026-01-01", to: "2026-07-07" }), null);
  assert.equal(period({ period: "custom", from: "2025-01-01", to: "2026-07-06" }), null);
});

test("Creator-only reports use recorded counts and support mobile, Persian print and download", { timeout: 35_000 }, async (t) => {
  const state = await mkdtemp(join(tmpdir(), "jarvis-reports-"));
  const password = randomUUID();
  const gatewayToken = join(state, "fixture-token");
  await writeFile(gatewayToken, randomUUID(), { mode: 0o600 });
  const db = openStore(state);
  await addUser(db, "report-creator", password, "creator");
  await addUser(db, "report-member", password, "member", invite(db));
  await addUser(db, "other-creator", password, "creator");
  const owner = db.prepare("SELECT id FROM users WHERE name='report-creator'").get().id;
  const turns = openConversations(db);
  const today = new Date().toISOString().slice(0, 10);
  const current = Date.parse(today + "T00:00:00Z") + 500;
  for (let i = 0; i < 9; i++) {
    turns.record(owner, "محتوای آزمایشی محرمانه", "پاسخ آزمایشی");
    db.prepare("UPDATE conversation_turns SET created=? WHERE id=last_insert_rowid()").run(current - (i % 4) * 86400_000);
  }
  db.exec(`CREATE TABLE model_attempts (route TEXT,model TEXT,started INTEGER,status TEXT,
      total INTEGER,latency INTEGER,evidence TEXT);
    INSERT INTO model_attempts VALUES
      ('local-fixture','stub/example',${current},'completed',32,120,'unverified_runtime'),
      ('local-fixture','stub/example',${current},'uncertain',NULL,350,'simulated'),
      ('local-fixture','stub/example',${current - 86400_000},'uncertain',NULL,NULL,'legacy_unknown')`);
  db.close();

  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const origin = "http://localhost:" + port;
  let gatewayRequests = 0;
  const gateway = createServer((socket) => { gatewayRequests++; socket.destroy(); }).listen(0, "127.0.0.1");
  await once(gateway, "listening");
  t.after(() => gateway.close());
  const server = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_STATE: state, JARVIS_SESSION_ADMIN: "report-creator",
      JARVIS_ORIGIN: origin, JARVIS_GATEWAY_CREATOR: "report-creator", JARVIS_GATEWAY_TOKEN_FILE: gatewayToken,
      JARVIS_GATEWAY_PORT: String(gateway.address().port) },
  });
  const stopped = once(server, "exit");
  t.after(async () => {
    server.kill();
    await stopped;
    await rm(state, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), stopped.then(() => { throw Error("Product startup failed"); })]);
  async function login(name) {
    const response = await fetch(origin + "/api/login", {
      method: "POST", headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ name, password }),
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const request = (params, cookie = "") => fetch(origin + "/api/admin/reports?" + params, { headers: { cookie } });
  assert.equal((await request("period=day")).status, 401);
  for (const account of ["report-member", "other-creator"]) {
    assert.equal((await request("format=csv", await login(account))).status, 403);
  }
  const cookie = await login("report-creator");
  const session = await (await fetch(origin + "/api/session", { headers: { cookie } })).json();
  assert.equal(session.chatAvailable, false);
  const blocked = await fetch(origin + "/api/chat", {
    method: "POST", headers: { cookie, origin, "X-CSRF-Token": session.csrf, "Content-Type": "application/json" },
    body: JSON.stringify({ message: "سلام" }),
  });
  assert.equal(blocked.status, 503);
  assert.deepEqual(await blocked.json(), { error: "no_model" });
  assert.equal(gatewayRequests, 0);
  const history = await (await request("period=week", cookie)).json();
  assert.ok(history.models.some(({ evidence }) => evidence === "legacy_unknown"));
  assert.equal((await request("period=other", cookie)).status, 400);
  const response = await request("period=day", cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  assert.deepEqual(data.accounts, { registered: 3, turns: 3, activeAccounts: 1 });
  assert.equal(data.trend[0].attempts, 1);
  assert.equal(data.trend[0].simulatedAttempts, 1);
  assert.equal(data.models.find((model) => model.evidence === "unverified_runtime").tokens, 32);
  assert.equal(data.models.find((model) => model.evidence === "simulated").tokens, null);
  assert.equal(data.financial.grossMarginPercent, null);
  assert.equal(data.credits.paidDispatch, "disabled");
  assert.ok(!JSON.stringify(data).includes("محتوای آزمایشی محرمانه"));
  const csv = await request("period=day&format=csv", cookie);
  assert.match(csv.headers.get("content-disposition"), /attachment/);
  assert.match(await csv.text(), /"models","stub stub\/example local-fixture unverified_runtime","tokens","32"/);
  assert.ok(reportCsv({ ...data, security: [{ operation: "=HYPERLINK()", count: 1 }] }).includes('"\'=HYPERLINK()"'));

  const output = process.env.JARVIS_REPORT_REVIEW_DIR;
  if (!output) return;
  const fixture = openStore(state);
  fixture.exec("UPDATE model_attempts SET evidence='simulated'");
  fixture.close();
  await mkdir(output, { recursive: true });
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    for (const [width, height] of [[1440, 940], [390, 844], [320, 740]]) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700 });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin + "/login");
      await page.locator("#auth [name=name]").fill("report-creator");
      await page.locator("#auth [name=password]").fill(password);
      await page.locator("#auth [type=submit]").click();
      const composer = page.locator("#draft");
      await composer.fill("مدیریت پروژه");
      if (width < 700) {
        const rail = page.locator(".rail");
        await composer.focus();
        assert.equal(await rail.evaluate((node) => getComputedStyle(node).visibility), "hidden");
        await composer.blur();
        assert.equal(await rail.evaluate((node) => getComputedStyle(node).visibility), "visible");
      }
      await page.locator("[data-action=codex-draft]").click();
      assert.match(await page.locator("#codex-preview").inputValue(), /مدیریت پروژه/);
      assert.equal(await composer.inputValue(), "مدیریت پروژه");
      await page.locator("[data-action=codex-use]").click();
      assert.match(await composer.inputValue(), /تحویل/);
      if (width < 700) await page.locator(".mobilemenu").click();
      await page.locator("nav [data-action=admin]").click();
      await page.locator("[data-action=admin-section-reports]").click();
      await page.locator('#admin-report-filter select').selectOption("custom");
      await page.locator('#admin-report-filter [name=from]').fill(data.period.from);
      await page.locator('#admin-report-filter [name=to]').fill(data.period.to);
      await page.locator('#admin-report-filter button').click();
      await page.locator("#admin-reports progress").first().waitFor();
      const report = page.locator("#admin-reports");
      assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
      if (width === 1440 || width === 390) {
        await page.locator("#admin-report-filter select").selectOption("week");
        await page.locator("#admin-report-filter button").click();
        await report.locator("progress").nth(5).waitFor();
        await page.locator("[data-action=admin-section-reports]").click();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(output, "reports-" + width + ".png"), animations: "disabled" });
      }
      const downloaded = page.waitForEvent("download");
      await report.getByRole("link", { name: "CSV" }).click();
      assert.match((await downloaded).suggestedFilename(), /^jarvis-report-.*\.csv$/);
      await page.evaluate(() => { window.print = () => document.body.setAttribute("data-print-called", "yes"); });
      await report.locator("[data-action=admin-report-print]").click();
      assert.equal(await page.locator("body").getAttribute("data-print-called"), "yes");
      await page.emulateMedia({ media: "print" });
      await page.locator("body").evaluate((body) => body.classList.add("printing-report"));
      assert.ok(await report.isVisible());
      assert.ok(!(await page.locator("#admin-overview").isVisible()));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
