import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { chmod, link, mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, openStore } from "../auth.mjs";
import { verifiedProductSocket } from "../customer-runtime.mjs";

const hostname = "jarvis.shadverse.ir";
const origin = "https://" + hostname;

test("private Unix ingress preserves a session across verified client IP changes", async (t) => {
  const state = await mkdtemp(join(tmpdir(), "jarvis-f06-access-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const socket = join(state, "http.sock");
  const password = randomUUID();
  const db = openStore(state);
  await addUser(db, "creator", password, "creator");
  db.close();

  const runner = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, JARVIS_STATE: state, JARVIS_PRODUCT_SOCKET: socket, JARVIS_ORIGIN: origin,
      JARVIS_SESSION_ADMIN: "creator", JARVIS_TRUST_LOCAL_PROXY_IP: "1" },
  });
  const stopped = once(runner, "exit");
  t.after(async () => { runner.kill(); await stopped; });
  await Promise.race([once(runner.stdout, "data"), stopped.then(() => assert.fail("Product did not start"))]);
  assert.equal((await stat(socket)).mode & 0o777, 0o660);
  const call = (path, body, extra = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? null : body instanceof URLSearchParams ? body.toString() : JSON.stringify(body);
    const req = request({
      socketPath: socket, path, method: payload ? "POST" : "GET",
      headers: { Host: hostname, Origin: origin, "X-Jarvis-Client-IP": "192.0.2.10",
        ...(payload ? { "Content-Type": "application/json" } : {}), ...extra },
    }, async (res) => {
      const data = [];
      for await (const chunk of res) data.push(chunk);
      resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(data).toString() });
    });
    req.on("error", reject);
    req.end(payload);
  });

  assert.equal((await call("/api/guide", undefined, { Host: "other.example" })).status, 403);
  assert.equal((await call(origin + "/api/guide")).status, 403);
  assert.equal((await call("/api/login", {}, { Origin: "https://other.example" })).status, 403);
  assert.equal((await call("/api/admin")).status, 401);
  for (const path of ["/v1/responses", "/tools/invoke", "/_openclaw/", "/control/", "/ws"])
    assert.equal((await call(path)).status, 404);

  const form = await call("/api/login", new URLSearchParams({ name: "fixture-user", password,
    destination: "https://off-site.example", entry: "guest", remember: "on" }),
  { "Content-Type": "application/x-www-form-urlencoded" });
  assert.equal(form.status, 303);
  assert.equal(form.headers.location, "/?result=credentials&flow=login");
  assert.ok(!form.headers.location.includes(password));

  const login = await call("/api/login", { name: "creator", password, remember: true });
  assert.equal(login.status, 200);
  assert.match(login.headers["set-cookie"][0], /HttpOnly; Secure; SameSite=Strict/u);
  assert.equal(login.headers["strict-transport-security"], "max-age=31536000");
  const session = login.headers["set-cookie"][0].split(";")[0];
  const csrf = JSON.parse(login.body).csrf;
  assert.ok(!login.body.includes(session.split("=")[1]) && !login.body.includes(password));
  const ip = { "X-Jarvis-Client-IP": "2001:db8::20", Cookie: session };
  assert.equal((await call("/api/session", undefined, ip)).status, 200);
  assert.equal((await call("/api/documents", { padding: "a".repeat(1_420_000) }, { ...ip, "X-CSRF-Token": csrf })).status, 413);

  const renewed = await call("/api/login", { name: "creator", password }, ip);
  assert.equal(renewed.status, 200);
  const newSession = renewed.headers["set-cookie"][0].split(";")[0];
  assert.equal((await call("/api/session", undefined, ip)).status, 401);
  assert.equal((await call("/api/logout", {}, { ...ip, Cookie: newSession, "X-CSRF-Token": csrf })).status, 403);
  const next = JSON.parse(renewed.body).csrf;
  const logout = await call("/api/logout", {}, { ...ip, Cookie: newSession, "X-CSRF-Token": next });
  assert.equal(logout.status, 200);
  assert.match(logout.headers["set-cookie"][0], /Max-Age=0/u);

  for (let count = 0; count < 40; count++)
    assert.ok([400, 429].includes((await call("/api/login", {}, { "X-Forwarded-For": "198.51.100.1" })).status));
  assert.equal((await call("/api/login", {}, { Forwarded: "for=198.51.100.2" })).status, 429);
  assert.equal((await call("/api/login", {}, { "X-Jarvis-Client-IP": "192.0.2.11" })).status, 400);
});

test("candidate ingress is HTTPS only and shares no upstream or forwarding trust with OpenClaw", async () => {
  const configuration = (await readFile(new URL("../release-template/domain.nginx.example", import.meta.url), "utf8"))
    .split("\n").filter((line) => !line.trimStart().startsWith("#")).join("\n");
  assert.deepEqual([...configuration.matchAll(/^\s*listen (.+);$/gmu)].map((match) => match[1]), ["443 ssl"]);
  assert.match(configuration, /server_name jarvis\.shadverse\.ir;/u);
  assert.match(configuration, /\$ssl_server_name != jarvis\.shadverse\.ir/u);
  assert.match(configuration, /\$http_host !~/u);
  assert.match(configuration, /include \/REVIEWED\/jarvis-private-access\.conf;/u);
  assert.match(configuration, /server unix:\/run\/jarvis-creator\/http\.sock;/u);
  const upstreams = [...configuration.matchAll(/proxy_pass (\S+);/gu)].map((match) => match[1]);
  assert.ok(upstreams.length && upstreams.every((upstream) => upstream === "http://shadverse_jarvis_product"));
  for (const header of ["Forwarded", "X-Forwarded-For", "X-Forwarded-Host", "Authorization", "Upgrade"])
    assert.ok(configuration.includes('proxy_set_header ' + header + ' "";'));
  for (const protection of ["proxy_set_header X-Jarvis-Client-IP $remote_addr;", "proxy_buffering off;",
    "limit_req zone=shadverse_jarvis_auth", "client_max_body_size 2m;"])
    assert.ok(configuration.includes(protection));
});

test("state aliases and writable socket directories are refused", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-f06-state-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  openStore(dir).close();
  const db = join(dir, "gate.sqlite");
  const anotherName = join(dir, "copied.sqlite");
  await link(db, anotherName);
  assert.throws(() => openStore(dir), /unshared product database/u);
  const socketDir = await mkdtemp(join(tmpdir(), "jarvis-f06-socket-"));
  t.after(() => rm(socketDir, { recursive: true, force: true }));
  await symlink(socketDir, join(dir, "alias"));
  assert.throws(() => verifiedProductSocket(join(dir, "alias", "http.sock")), /socket directory/u);
  await chmod(socketDir, 0o770);
  assert.throws(() => verifiedProductSocket(join(socketDir, "http.sock")), /socket directory/u);
});
