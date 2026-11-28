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
  const pauseAll = { operation: "pause", target: "all" };
  assert.equal((await post("guardian", pauseAll, deviceOne)).status, 403);
  const stopped = await post("guardian", pauseAll, admin);
  assert.equal(stopped.status, 200);
  const { features } = await stopped.json();
  assert.equal(features.length, 5);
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
    assert.equal(await page.locator("#auth [name=password]").inputValue(), "");
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator("#draft").waitFor();
    const cookie = (await page.context().cookies()).find(({ name }) => name === "__Host-jarvis");
    assert.ok(cookie.httpOnly && cookie.secure && cookie.expires * 1000 > Date.now());
    const storage = await page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage)]);
    assert.ok(!storage.includes(password));
  } finally {
    await browser.close();
  }

  // Exhaust one proxy client budget without using valid credentials or consuming scrypt capacity.
  for (let attempt = 0; attempt < 40; attempt++) {
    assert.equal((await post("login", {}, {
      "X-Jarvis-Client-IP": "192.0.2.1",
      "X-Forwarded-For": "203.0.113." + (attempt + 1),
    })).status, 400);
  }
  assert.equal((await post("login", {}, { "X-Jarvis-Client-IP": "192.0.2.1" })).status, 429);
  assert.equal((await post("login", {}, { "X-Jarvis-Client-IP": "192.0.2.2" })).status, 400);
});
