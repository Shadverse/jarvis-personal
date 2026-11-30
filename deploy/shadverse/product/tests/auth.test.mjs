import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { addUser, openStore, invite } from "../auth.mjs";

test("Persian Gate with isolated accounts", { timeout: 60000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-gate-test-"));
  const db = openStore(dir);
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + port;
  const env = {
    ...process.env,
    PORT: String(port),
    JARVIS_STATE: dir,
    JARVIS_SESSION_ADMIN: "creator",
    JARVIS_ORIGIN: origin,
  };
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd,
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => {
    const exited = once(server, "exit");
    server.kill();
    await exited;
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server exited");
    }),
  ]);
  const password = randomUUID();
  const post = (route, body, extra = {}) =>
    fetch(origin + "/api/" + route, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...extra },
      body: JSON.stringify(body),
    });
  const get = (route, cookie = "") =>
    fetch(origin + "/api/" + route, { headers: { Cookie: cookie } });
  const credentials = (name) => ({ name, password });
  const auth = async (name) => {
    const response = await post("login", credentials(name));
    assert.equal(response.status, 200);
    const header = response.headers.get("set-cookie");
    for (const flag of [
      "__Host-jarvis=",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Path=/",
      "Max-Age=14400",
    ])
      assert.ok(header.includes(flag));
    return { cookie: header.split(";")[0], body: await response.json() };
  };
  await addUser(db, "creator", password, "creator");
  await t.test("Activation codes expire, are single use and grant only membership", async () => {
    const expired = invite(db);
    db.prepare("UPDATE codes SET expires=0").run();
    const activate = (name, code) =>
      post("activate", { ...credentials(name), code, role: "creator" });
    assert.equal((await activate("guest", expired)).status, 400);
    const code = invite(db);
    assert.ok(!db.prepare("SELECT id FROM codes WHERE id=?").get(code));
    assert.equal((await activate("creator", code)).status, 400);
    const results = await Promise.all([activate("guest", code), activate("guest", code)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
    const rows = db.prepare("SELECT role,hash,salt FROM users ORDER BY id").all();
    assert.equal(rows[1].role, "member");
    assert.notEqual(rows[0].hash, rows[1].hash);
    assert.notEqual(rows[0].salt, rows[1].salt);
  });
  await t.test(
    "Only Creator can read the account directory and session metadata has no Gateway link",
    async () => {
      const member = await auth("guest"),
        creator = await auth("creator");
      assert.equal(member.body.controlUI, undefined);
      assert.equal(creator.body.controlUI, undefined);
      assert.equal(creator.body.chatAvailable, false);
      assert.equal((await get("admin")).status, 401);
      assert.equal((await get("admin", member.cookie)).status, 403);
      const result = await get("admin", creator.cookie);
      assert.deepEqual(
        (await result.json()).users.map((u) => u.name),
        ["creator", "guest"],
      );
      const session = await get("session", member.cookie);
      assert.equal(session.headers.get("cache-control"), "no-store");
      assert.equal((await session.json()).name, "guest");
      assert.ok(!db.prepare("SELECT id FROM sessions WHERE id=?").get(member.cookie.split("=")[1]));
    },
  );
  await t.test("Only the configured Creator can revoke and audit active member sessions", async () => {
    await addUser(db, "othercreator", password, "creator");
    const administrator = await auth("creator");
    const other = await auth("othercreator");
    const first = await auth("guest");
    const second = await auth("guest");
    const revoke = (actor, member, csrf = actor.body.csrf) =>
      post("admin", { operation: "revoke_member_sessions", member }, {
        Cookie: actor.cookie,
        "X-CSRF-Token": csrf,
      });
    assert.equal((await revoke(first, "guest")).status, 403);
    assert.equal((await revoke(other, "guest")).status, 403);
    assert.equal((await revoke(administrator, "guest", "wrong")).status, 403);
    assert.equal((await revoke(administrator, "othercreator")).status, 404);
    assert.equal((await get("session", first.cookie)).status, 200);
    const result = await revoke(administrator, "guest");
    assert.equal(result.status, 200);
    const { count, revocations } = await result.json();
    assert.ok(count >= 2);
    assert.equal(revocations.length, 1);
    assert.equal(revocations[0].member, "guest");
    assert.equal(revocations[0].count, count);
    assert.deepEqual(Object.keys(revocations[0]).sort(), ["count", "member", "recorded"]);
    for (const member of [first, second])
      assert.equal((await get("session", member.cookie)).status, 401);
    assert.equal((await get("session", other.cookie)).status, 200);
    assert.equal((await get("session", administrator.cookie)).status, 200);
    assert.equal((await (await get("admin", other.cookie)).json()).revocations, undefined);
    assert.deepEqual(await (await revoke(administrator, "guest")).json(), { count: 0, revocations });
  });
  await t.test("Guardian suspends and restores members without reviving a session", async () => {
    await addUser(db, "guardmember", password, "member", invite(db));
    const admin = await auth("creator"), member = await auth("guardmember"), other = await auth("othercreator");
    const actor = (entry) => ({ Cookie: entry.cookie, "X-CSRF-Token": entry.body.csrf });
    const apply = (operation, target, entry = admin) => post("guardian", { operation, target }, actor(entry));
    assert.equal((await get("guardian", member.cookie)).status, 403);
    assert.equal((await apply("suspend", "guardmember", other)).status, 403);
    assert.equal((await apply("suspend", "creator")).status, 404);
    assert.equal((await post("guardian", { operation: "suspend", target: "guardmember" }, { Cookie: admin.cookie })).status, 403);
    const suspended = await (await apply("suspend", "guardmember")).json();
    assert.deepEqual(suspended.suspended, ["guardmember"]);
    assert.equal((await get("session", member.cookie)).status, 401);
    assert.equal((await post("login", credentials("guardmember"))).status, 401);
    const repeated = await (await apply("suspend", "guardmember")).json();
    assert.equal(repeated.audit.length, 1);
    assert.equal((await apply("restore", "guardmember")).status, 200);
    assert.equal((await get("session", member.cookie)).status, 401);
    assert.equal((await get("session", (await auth("guardmember")).cookie)).status, 200);
  });
  await t.test("Origin and CSRF checks protect sign-in and logout", async () => {
    const who = await auth("creator");
    assert.equal(
      (await post("login", credentials("creator"), { Origin: "https://other.invalid" })).status,
      403,
    );
    assert.equal((await post("logout", {}, { Cookie: who.cookie })).status, 403);
    assert.equal((await get("session", who.cookie)).status, 200);
    assert.equal(
      (await post("logout", {}, { Cookie: who.cookie, "X-CSRF-Token": who.body.csrf })).status,
      200,
    );
    assert.equal((await get("session", who.cookie)).status, 401);
  });
  await t.test("Expiry and operator revocation invalidate issued sessions", async () => {
    const member = await auth("guest"),
      other = await auth("creator");
    execFileSync(process.execPath, ["manage.mjs", "revoke", "guest"], { cwd, env });
    assert.equal((await get("session", member.cookie)).status, 401);
    assert.equal((await get("session", other.cookie)).status, 200);
    db.exec("UPDATE sessions SET expires=0");
    assert.equal((await get("session", other.cookie)).status, 401);
  });
  await t.test("Repeated login failures reach the account rate limit", async () => {
    for (let i = 0; i < 8; i++)
      assert.equal((await post("login", credentials("unused"))).status, 401);
    assert.equal((await post("login", credentials("unused"))).status, 429);
  });
  await t.test("Guide discovery, language, mobile sizing and contextual sign-in", async () => {
    assert.ok(await addUser(db, "guidevisitor", password, "member", invite(db)));
    const response = await get("guide");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const guide = await response.json();
    assert.deepEqual(Object.keys(guide).sort(), ["availability", "guideVersion", "sourceCommit"]);
    assert.equal(guide.availability.projects, "sign_in");
    assert.equal(guide.availability.transcription, "provider");
    assert.equal(guide.availability.execution, "unavailable");
    assert.match(guide.sourceCommit, /^[0-9a-f]{40}$/u);
    assert.equal((await post("guide", {})).status, 405);
    assert.equal((await get("skills")).status, 401);

    const requireUI = createRequire(new URL("../../../../ui/package.json", import.meta.url));
    const browser = await requireUI("playwright").chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 760 }, isMobile: true, hasTouch: true });
      await page.goto(origin + "/guide");
      await page.locator("#guide-title").waitFor();
      assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
      await page.locator('[data-action="guide-skip"]').click();
      await page.reload();
      await page.locator('[data-action="guide-restart"]').waitFor();
      await page.locator('[data-action="lang"]').click();
      assert.equal(await page.locator("html").getAttribute("dir"), "ltr");
      await page.locator("#guide-filter").selectOption("commands");
      await page.locator("#guide-search").fill("پروژه بساز");
      const results = page.locator("#guide-results");
      assert.match(await results.innerText(), /create project Travel plan/u);
      assert.equal(await results.locator("li").count(), 1);
      await page.locator('[data-action="guide-select-projects"]').click();
      assert.equal(await page.locator("#guide-detail-title").evaluate((el) => el === document.activeElement), true);
      const tryButton = page.locator('[data-action="guide-try-projects"]');
      await tryButton.click();
      await page.getByRole("dialog").waitFor();
      assert.match(await page.getByRole("dialog").innerText(), /Sign in to continue · Projects/u);
      await page.keyboard.press("Escape");
      assert.equal(await tryButton.evaluate((el) => el === document.activeElement), true);
      await tryButton.click();
      await page.locator("#auth [name=name]").fill("guidevisitor");
      await page.locator("#auth [name=password]").fill(password);
      await page.locator("#auth [type=submit]").click();
      await page.getByRole("button", { name: "Open capability" }).waitFor();
      assert.equal(await page.locator('[data-action="guide-ask-projects"]').count(), 0);
      await tryButton.click();
      await page.locator('[data-workspace="projects"]').waitFor();
      assert.equal(await page.locator("#guide-title").count(), 0);
    } finally {
      await browser.close();
    }
  });
  await t.test("Guest preview resumes a registered member into Projects and preserves Creator sign-in and logout", async () => {
    const requireUI = createRequire(new URL("../../../../ui/package.json", import.meta.url));
    const browser = await requireUI("playwright").chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    try {
      const page = await browser.newPage();
      await page.goto(origin);
      const preview = (id) => page.locator(`[data-action="guest-view-${id}"]`);
      assert.equal(await page.locator("#auth").count(), 0);
      assert.equal(await page.locator('[data-action="admin"], [data-action="mic"], #draft').count(), 0);
      for (const module of ["chat", "voice", "vision", "projects", "meetings", "studio", "plans"])
        assert.equal(await preview(module).count(), 1);
      assert.equal(await page.evaluate(async () => (await fetch("/api/actions")).status), 401);
      assert.equal((await post("chat", { message: "آزمون" })).status, 401);
      await preview("meetings").click();
      assert.equal(await page.locator('[data-action="guest-continue"]').count(), 1);
      await preview("projects").click();
      const enter = page.locator('[data-action="guest-continue"]');
      await enter.click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      assert.equal(await enter.evaluate((control) => control === document.activeElement), true);
      await enter.click();
      await page.locator('[data-action="activation"]').click();
      await page.locator("#auth [name=name]").fill("visitor");
      await page.locator("#auth [name=password]").fill(password);
      await page.locator("#auth [name=code]").fill(invite(db));
      await page.locator("#auth [type=submit]").click();
      await page.locator("#auth [name=code]").waitFor({ state: "detached" });
      await page.locator("#auth [name=name]").fill("visitor");
      await page.locator("#auth [name=password]").fill(password);
      await page.locator("#auth [type=submit]").click();
      await page.locator('[data-workspace="projects"]').waitFor();
      assert.equal(await page.locator('nav [data-action="admin"]').count(), 0);
      await page.locator('nav [data-action="main"]').click();
      await page.locator("#draft").waitFor();
      const actions = () => page.locator("#product-navigation nav button").evaluateAll(items =>
        items.map(item => item.dataset.action));
      const shared = await actions();
      await page.goBack();
      await page.locator('[data-workspace="projects"]').waitFor();
      assert.deepEqual(await actions(),shared);
      assert.equal(new URL(page.url()).searchParams.get("view"),"workspace");
      await page.goto(origin + "/?view=memory");
      await page.locator('[data-workspace="memory"]').waitFor();
      assert.equal(await page.locator('#product-navigation [aria-current="page"]').getAttribute("data-action"),"tab-memory");
      await page.goto(origin + "/?view=admin");
      await page.locator("#draft").waitFor();
      assert.equal(await page.locator('#product-navigation [data-action=admin]').count(),0);
      await page.locator("[data-action=logout]").click();
      const guestLogin = page.locator('[data-action="guest-signin"]');
      await guestLogin.click();
      await page.locator("[name=name]").fill("creator");
      await page.locator("[name=password]").fill(password);
      await page.locator("[type=submit]").click();
      await page.locator("#draft").waitFor();
      assert.equal(await page.locator(".send").isDisabled(), true);
      await page.reload();
      await page.locator("#draft").waitFor();
      await page.locator("nav [data-action=admin]").click();
      const guest = await auth("guest");
      const revoke = page.locator('[data-action="revoke-member-guest"]');
      await revoke.waitFor();
      page.once("dialog", (dialog) => dialog.accept());
      await revoke.click();
      await page.getByRole("status").filter({ hasText: "نشست‌های فعال باطل شدند." }).waitFor();
      assert.equal((await get("session", guest.cookie)).status, 401);
      assert.equal(await page.evaluate(() => document.cookie.includes("jarvis")), false);
      assert.equal(
        await page.evaluate(async () => Boolean(await navigator.serviceWorker.ready)),
        true,
      );
      await page.locator("[data-action=logout]").click();
      await guestLogin.waitFor();
      await page.reload();
      await guestLogin.waitFor();
      assert.equal(await page.evaluate(async () => (await fetch("/api/session")).status), 401);
    } finally {
      await browser.close();
    }
  });
});
