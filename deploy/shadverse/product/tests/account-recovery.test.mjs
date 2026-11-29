import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, invite, issueRecovery, openStore, rememberedSessionAge } from "../auth.mjs";

test("verified recovery, remembered sessions and registration controls through Persian Gate endpoints", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-account-recovery-"));
  const db = openStore(dir);
  const password = randomUUID();
  const creator = { name: "creator", password };
  const member = { name: "member", password };
  await addUser(db, creator.name, password, "creator");
  await addUser(db, member.name, password, "member", invite(db));
  await addUser(db, "othercreator", password, "creator");
  const otherMember = { name: "othermember", password };
  await addUser(db, otherMember.name, password, "member", invite(db));
  const reserved = createServer().listen(0, "127.0.0.1");
  await once(reserved, "listening");
  const port = reserved.address().port;
  await new Promise((resolve) => reserved.close(resolve));
  const origin = "http://localhost:" + port;
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: { ...process.env, JARVIS_STATE: dir, JARVIS_ORIGIN: origin, PORT: String(port), JARVIS_SESSION_ADMIN: "creator", JARVIS_TRUST_LOCAL_PROXY_IP: "1" },
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), exit.then(() => assert.fail("Server exited"))]);
  const get = (path, headers) => fetch(origin + "/api/" + path, { headers });
  const post = (path, body, headers) => fetch(origin + "/api/" + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const signIn = async (credentials, remember) => {
    const response = await post("login", { ...credentials, remember });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/u);
    if (remember) assert.match(cookie, new RegExp("Max-Age=" + rememberedSessionAge + "$", "u"));
    else assert.doesNotMatch(cookie, /Max-Age=/u);
    const { csrf } = await response.json();
    return { Cookie: cookie.split(";")[0], "X-CSRF-Token": csrf };
  };
  const admin = await signIn(creator, false);
  const deviceOne = await signIn(member, true);
  const deviceTwo = await signIn(member, false);
  const other = await signIn(otherMember, false);
  assert.equal((await get("admin", await signIn({ ...creator, name: "othercreator" }, false))).status, 403);
  const pauseAll = { operation: "pause", target: "all" };
  assert.equal((await post("guardian", pauseAll, deviceOne)).status, 403);
  const stopped = await post("guardian", pauseAll, admin);
  assert.equal(stopped.status, 200);
  const { features } = await stopped.json();
  assert.equal(features.length, 8);
  assert.ok(features.every(({ paused }) => paused));
  assert.equal((await post("guardian", { operation: "resume", target: "all" }, admin)).status, 400);
  assert.equal((await post("guardian", { operation: "resume", target: "inference" }, admin)).status, 200);
  const issue = { operation: "registration_issue" };
  assert.equal((await get("admin", deviceOne)).status, 403);
  assert.equal((await post("admin", issue, deviceOne)).status, 403);
  assert.equal((await post("admin", issue, { Cookie: admin.Cookie })).status, 403);
  const issued = await post("admin", issue, admin);
  assert.equal(issued.status, 201);
  assert.equal(issued.headers.get("cache-control"), "no-store");
  const { code, active } = await issued.json();
  const administration = await (await get("admin", admin)).json();
  assert.equal(administration.health.inference, "closed");
  assert.equal(JSON.stringify(administration).includes(code), false);
  assert.equal((await post("admin", { operation: "registration_revoke", ref: active[0].ref }, admin)).status, 200);
  assert.equal((await post("activate", { name: "visitor", password, code })).status, 400);

  assert.equal((await get("voice/admission", deviceOne)).status, 503);
  assert.equal((await post("guardian", { operation: "resume", target: "voice" }, admin)).status, 200);
  assert.equal((await get("voice/admission", deviceOne)).status, 200);

  const date = new Date(Date.now() + 32 * 86400_000).toISOString().slice(0, 10);
  const offer = { operation: "plan_issue", account: member.name, plan: "pro", term: "monthly", date };
  const issuePlan = async (plan = "pro", term = "monthly") => {
    const response = await post("admin", { ...offer, plan, term }, admin);
    assert.equal(response.status, 201);
    return (await response.json()).code;
  };
  assert.equal((await post("admin", { ...offer, date: "2025-02-30" }, admin)).status, 400);
  const adminSnapshot = async () => (await (await get("admin", admin)).json());
  const firstCode = await issuePlan();
  const planCode = await issuePlan("ultra", "annual");
  const redeem = (code, actor = deviceOne) => post("subscription", { code }, actor);
  assert.equal((await redeem(firstCode)).status, 400);
  assert.equal((await redeem(planCode, other)).status, 400);
  assert.equal((await redeem(planCode, { Cookie: deviceOne.Cookie })).status, 403);
  const redemptions = await Promise.all([redeem(planCode), redeem(planCode)]);
  assert.deepEqual(redemptions.map(({ status }) => status).sort(), [200, 400]);
  assert.equal((await (await get("subscription", deviceOne)).json()).membership.plan, "ultra");
  assert.equal((await get("meetings", deviceOne)).status, 200);
  assert.deepEqual((await adminSnapshot()).report.accounts.activeTerms,
    [{ plan: "ultra", term: "annual", count: 1 }]);

  const create = (name) => post("actions", { action: "project.create", input: { name } }, deviceOne);
  for (let i = 0; i < 5; i++) assert.equal((await create("Synthetic project " + i)).status, 200);
  await post("memory", { operation: "add", text: "PRIVATE-F05-MARKER" }, deviceOne);
  const down = await issuePlan("free");
  assert.equal((await redeem(down)).status, 200);
  assert.equal((await create("Over quota")).status, 409);
  assert.equal((await get("meetings", deviceOne)).status, 403);
  assert.equal((await (await get("actions", deviceOne)).json()).projects.length, 5);

  const renewal = await issuePlan();
  assert.equal((await redeem(renewal)).status, 200);
  assert.deepEqual((await adminSnapshot()).report.accounts.activeTerms,
    [{ plan: "pro", term: "monthly", count: 1 }]);
  db.exec("UPDATE member_plans SET expires=0");
  assert.equal((await get("meetings", deviceOne)).status, 403);
  assert.equal((await (await get("subscription", deviceOne)).json()).membership.status, "expired");
  const expiredCode = await issuePlan();
  db.exec("UPDATE plan_codes SET expires=0 WHERE redeemed IS NULL AND revoked IS NULL");
  assert.equal((await redeem(expiredCode)).status, 400);
  const revokedCode = await issuePlan();
  const snapshot = await adminSnapshot();
  const pending = snapshot.planCodes.find((row) => !row.redeemed && !row.revoked && row.expires > Date.now());
  assert.equal((await post("admin", { operation: "plan_revoke", ref: pending.ref }, admin)).status, 200);
  assert.equal((await redeem(revokedCode)).status, 400);
  assert.equal(snapshot.report.commercialMode, "test");
  assert.equal(snapshot.report.actualProviderSpendMicros, null);
  assert.equal(snapshot.report.revenueMicros, null);
  assert.equal(snapshot.report.accounts.redeemed, 3);
  assert.deepEqual(snapshot.report.accounts.activeTerms, []);
  assert.equal(snapshot.health.backup, null);
  assert.equal(snapshot.health.officialLiveAcceptance, false);
  assert.ok(snapshot.registration.redemptions.some(({ account }) => account === member.name));
  assert.ok(snapshot.users.find(({ name }) => name === member.name).created);
  assert.ok(snapshot.audit.some(({ operation }) => operation === "plan_issue"));
  const serialized = JSON.stringify(snapshot);
  for (const value of [planCode, revokedCode, password, "PRIVATE-F05-MARKER"]) assert.equal(serialized.includes(value), false);
  const filtered = await (await get("admin?q=othermem", admin)).json();
  assert.deepEqual(filtered.users.map(({ name }) => name), [otherMember.name]);

  assert.equal((await post("guardian", { operation: "revoke", target: otherMember.name }, admin)).status, 200);
  assert.equal((await get("session", other)).status, 401);
  assert.equal((await post("guardian", { operation: "restore", target: otherMember.name }, admin)).status, 409);
  const recovery = await fetch(origin + "/api/admin/recovery", {
    method: "POST", headers: { Cookie: admin.Cookie, Origin: origin },
    body: new URLSearchParams({ account: member.name, verified: "yes", csrf: admin["X-CSRF-Token"] }),
  });
  assert.equal(recovery.status, 200);
  assert.match(recovery.headers.get("content-disposition"), /^attachment;/u);
  assert.equal(recovery.headers.get("cache-control"), "no-store");
  const downloaded = (await recovery.text()).trim();
  assert.match(downloaded, /^[A-Za-z0-9_-]{43}$/u);
  assert.equal(JSON.stringify(await adminSnapshot()).includes(downloaded), false);
  db.prepare("UPDATE sessions SET authenticated=0 WHERE csrf=?").run(admin["X-CSRF-Token"]);
  assert.equal((await post("admin", offer, admin)).status, 403);
  assert.equal((await post("guardian", { operation: "pause", target: "voice" }, admin)).status, 200);
  assert.equal((await post("guardian", { operation: "resume", target: "voice" }, admin)).status, 403);

  const old = issueRecovery(db, member.name);
  const fresh = issueRecovery(db, member.name);
  assert.equal(db.prepare("SELECT digest FROM account_recovery").get().digest.includes(fresh), false);
  const newPassword = randomUUID();
  const reset = (code, account = member) => ({ name: account.name, code, password: newPassword });
  assert.equal((await post("recover", reset(old))).status, 401);
  assert.equal((await post("recover", reset(fresh, creator), { Origin: "https://other.example" })).status, 403);
  assert.equal((await post("recover", reset(fresh, creator))).status, 401);
  const races = await Promise.all([post("recover", reset(fresh)), post("recover", reset(fresh))]);
  assert.deepEqual(races.map(({ status }) => status).sort(), [200, 401]);
  for (const device of [deviceOne, deviceTwo]) assert.equal((await get("session", device)).status, 401);
  assert.equal((await get("session", admin)).status, 200);
  assert.equal((await post("login", member)).status, 401);
  const newSession = await signIn({ ...member, password: newPassword }, true);
  assert.equal((await post("logout", {}, newSession)).status, 200);
  assert.equal((await get("session", newSession)).status, 401);

  const expired = issueRecovery(db, member.name);
  db.exec("UPDATE account_recovery SET expires=0");
  assert.equal((await post("recover", reset(expired))).status, 401);
  const browserAccount = "browser-member";
  await addUser(db, browserAccount, newPassword, "member", invite(db));
  const browserCode = issueRecovery(db, browserAccount);
  const requireUI = createRequire(new URL("../../../../ui/package.json", import.meta.url));
  const browser = await requireUI("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  try {
    const page = await browser.newPage();
    await page.goto(origin + "/login");
    await page.locator('[data-action="recovery"]').click();
    await page.locator("#auth [name=name]").fill(browserAccount);
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [name=code]").fill(browserCode);
    await page.locator('[data-action="reveal"]').click();
    assert.equal(await page.locator("#auth [name=password]").getAttribute("type"), "text");
    await page.locator("#auth [type=submit]").click();
    await page.locator("#auth [name=remember]").check();
    await page.locator("#auth [name=name]").fill(browserAccount);
    assert.equal(await page.locator("#auth [name=password]").inputValue(), "");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator("#draft").waitFor();
    const cookie = (await page.context().cookies()).find(({ name }) => name === "__Host-jarvis");
    assert.ok(cookie.httpOnly && cookie.secure && cookie.expires * 1000 > Date.now());
    const storage = await page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage)]);
    assert.ok(!storage.includes(password));
    const portal = await browser.newPage();
    await portal.goto(origin + "/login");
    await portal.locator("#auth [name=name]").fill(creator.name);
    await portal.locator("#auth [name=password]").fill(password);
    await portal.locator("#auth [type=submit]").click();
    await portal.locator('nav [data-action="admin"]').click();
    await portal.locator("#admin-overview").waitFor();
    const issueForm = portal.locator("#admin-plan-issue");
    await issueForm.locator("[name=account]").fill(browserAccount);
    await issueForm.locator("[name=plan]").selectOption("pro");
    await issueForm.locator("[name=date]").fill(date);
    portal.once("dialog", (dialog) => dialog.accept());
    await issueForm.locator("[type=submit]").click();
    const delivered = portal.locator("#admin-codes input[readonly]");
    await delivered.waitFor();
    const grant = await delivered.inputValue();
    await portal.locator('[data-action="registration-hide"]').click();
    assert.equal(await delivered.count(), 0);
    await page.locator('nav [data-action="plans"]').click();
    await page.locator("#plan-redeem [name=code]").fill(grant);
    await page.locator("#plan-redeem [type=submit]").click();
    await page.locator(".surface h2").getByText("Pro", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }

  // A TCP peer never supplies trusted identity, even with the legacy opt-in set.
  let limited = false;
  for (let attempt = 0; attempt < 41 && !limited; attempt++)
    limited = (await post("login", {}, { "X-Jarvis-Client-IP": "192.0.2.1" })).status === 429;
  assert.ok(limited);
  assert.equal((await post("login", {}, { "X-Jarvis-Client-IP": "192.0.2.2" })).status, 429);
});
