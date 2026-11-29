import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { addUser, openStore } from "../auth.mjs";
import { openEntitlements } from "../entitlements.mjs";
import { openPlanCodes } from "../plan-codes.mjs";
import { openConversations } from "../conversations.mjs";
import { copyState } from "../release.mjs";

const cwd = fileURLToPath(new URL("../", import.meta.url));

test("two customer processes and the Creator own separate data and execution boundaries", { timeout: 20_000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "jarvis-tenants-"));
  const children = [];
  t.after(async () => {
    for (const child of children) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const stopped = once(child, "exit");
      child.kill();
      await stopped;
    }
    await rm(root, { recursive: true, force: true });
  });
  const password = randomUUID();
  const creatorDir = join(root, "creator");
  const db = openStore(creatorDir);
  await addUser(db, "creator", password, "creator");
  db.close();
  const tokenPath = join(root, "creator.token");
  await writeFile(tokenPath, randomUUID(), { mode: 0o600 });
  const gateway = createServer((req, res) => {
    calls++;
    res.end(JSON.stringify({
      status: "completed",
      output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "پاسخ آزمایشی" }] }],
    }));
  }).listen(0, "127.0.0.1");
  let calls = 0;
  await once(gateway, "listening");
  t.after(() => new Promise((resolve) => gateway.close(resolve)));
  const slot = createServer().listen(0, "127.0.0.1");
  await once(slot, "listening");
  const port = slot.address().port;
  await new Promise((resolve) => slot.close(resolve));
  const privilege = {
    JARVIS_GATEWAY_TOKEN_FILE: tokenPath,
    JARVIS_GATEWAY_CREATOR: "creator",
    JARVIS_GATEWAY_PORT: String(gateway.address().port),
  };
  async function start(env) {
    const child = spawn(process.execPath, ["server.mjs"], { cwd, env });
    children.push(child);
    let errors = "";
    child.stderr.on("data", (chunk) => { errors += chunk; });
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(([code]) => assert.fail(`App exited ${code}: ${errors}`)),
    ]);
  }
  function client(origin, connection) {
    const host = new URL(origin).host;
    return (path, body, session = {}) => new Promise((resolve, reject) => {
      const req = request({
        ...connection,
        path: "/api/" + path,
        method: body === undefined ? "GET" : "POST",
        headers: {
          Host: host,
          Origin: origin,
          "Content-Type": "application/json",
          Cookie: session.cookie ?? "",
          "X-CSRF-Token": session.csrf ?? "",
        },
      }, (res) => {
        const parts = [];
        res.on("data", (chunk) => parts.push(chunk));
        res.on("end", () => {
          const bytes = Buffer.concat(parts);
          const data = res.headers["content-type"]?.startsWith("application/json") ? JSON.parse(bytes) : bytes;
          resolve({ status: res.statusCode, data, cookie: res.headers["set-cookie"]?.[0].split(";")[0] });
        });
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  async function customer(name, gatewayFile) {
    const dir = join(root, name);
    const socketDir = join(root, name + "-sock");
    const socketPath = join(socketDir, "jarvis.sock");
    await mkdir(socketDir, { mode: 0o700 });
    const origin = `https://${name}.example.invalid`;
    const env = {
      ...privilege,
      JARVIS_STATE: dir,
      JARVIS_CUSTOMER_ACCOUNT: name,
      JARVIS_CUSTOMER_SOCKET: socketPath,
      JARVIS_ORIGIN: origin,
      JARVIS_MODEL_POLICY_FILE: "/unreadable-creator-policy",
      ...(gatewayFile ? { JARVIS_CUSTOMER_GATEWAY_FILE: gatewayFile } : {}),
    };
    const code = execFileSync(process.execPath, ["manage.mjs", "invite"], { cwd, env }).toString().trim();
    await start(env);
    assert.equal((await stat(socketPath)).mode & 0o777, 0o660);
    const api = client(origin, { socketPath });
    assert.equal((await api("activate", { name: "stranger", password, code })).status, 400);
    assert.equal((await api("activate", { name, password, code })).status, 201);
    return { api, env, dir };
  }
  async function login(api, name) {
    const result = await api("login", { name, password });
    assert.equal(result.status, 200);
    return { cookie: result.cookie, csrf: result.data.csrf };
  }
  const origin = "http://localhost:" + port;
  await start({ ...privilege, JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY: "1", PORT: String(port), JARVIS_STATE: creatorDir, JARVIS_ORIGIN: origin });
  const creator = client(origin, { host: "127.0.0.1", port });
  const alice = await customer("alice");
  const bob = await customer("bobby");
  const a = await login(alice.api, "alice");
  const future = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  function override(tenant, ...args) {
    return JSON.parse(execFileSync(process.execPath, ["manage.mjs", "entitlement", ...args], {
      cwd, env: tenant.env,
    }));
  }
  const b = await login(bob.api, "bobby");
  const c = await login(creator, "creator");

  for (const [api, session] of [[alice.api, b], [bob.api, a], [creator, a], [alice.api, c]])
    assert.equal((await api("session", undefined, session)).status, 401);
  assert.equal((await creator("login", { name: "alice", password })).status, 401);
  const guide = (api, auth) => api("guide", undefined, auth);
  const free = (await guide(alice.api, a)).data.availability;
  assert.equal(free.meetings, "plan");
  assert.equal(free.workflows, "plan");
  assert.equal(free.chat, "unavailable");
  assert.equal(free.skills, "permission");
  assert.equal((await guide(alice.api, c)).data.availability.meetings, "sign_in");
  const creatorGuide = (await guide(creator, c)).data;
  assert.equal(creatorGuide.availability.chat, "provider");
  assert.deepEqual(Object.keys(creatorGuide).sort(), ["availability", "guideVersion", "sourceCommit"]);
  assert.equal(calls, 0);

  for (const route of ["models", "admin", "creator/bootstrap"])
    assert.equal((await alice.api(route, undefined, a)).status, 403);
  for (const route of ["chat", "research", "vision", "devices"])
    assert.equal((await alice.api(route, {}, a)).status, 403);
  assert.equal(calls, 0);
  assert.equal((await creator("chat", { message: "آزمون" }, c)).status, 200);
  assert.equal(calls, 1);

  const create = { action: "project.create", input: { name: "پروژهٔ آزمایشی" } };
  const project = (await alice.api("actions", create, a)).data.projects[0];
  const other = (await bob.api("actions", create, b)).data.projects[0];
  assert.notEqual(project.id, other.id);
  assert.equal((await bob.api("actions?project=" + project.id, undefined, b)).status, 404);
  assert.equal((await alice.api("memory", { operation: "add", text: "ترجیح آزمایشی", kind: "preference", contextAllowed: true, projectId: project.id }, a)).status, 200);
  assert.equal((await bob.api("memory?project=" + project.id, undefined, b)).status, 404);
  const discover = await alice.api("personal-skills", { operation: "discover" }, a);
  const [{ kind, id, revision }] = discover.data.evidence;
  const privateSkill = await alice.api("personal-skills", { operation: "generate", recipe: "style",
    evidence: [{ kind, id, revision }], title: "ترجیحات مالک" }, a);
  assert.equal(privateSkill.status, 200);
  const skillId = privateSkill.data.skill.id;
  for (const [api, auth] of [[bob.api, b], [creator, c]]) {
    assert.equal((await api("personal-skills?id=" + skillId, undefined, auth)).status, 404);
    assert.equal((await api("personal-skills", { operation: "approve", id: skillId, expected: 1 }, auth)).status, 404);
  }
  assert.equal((await alice.api("personal-skills", { operation: "approve", id: skillId, expected: 1 }, a)).status, 200);
  const execution = (await alice.api("personal-skills", { operation: "execute", id: skillId, expected: 1 }, a)).data.result;
  assert.match(execution.items[0].text, /ترجیح/);
  const toolAttempt = { operation: "tool-prepare", id: skillId, expected: 1, projectId: project.id,
    tool: "evidence_count", spendMicros: 0 };
  assert.equal((await alice.api("personal-skills", toolAttempt, a)).data.error, "skill_tool_denied");
  assert.equal((await creator("personal-skills", toolAttempt, c)).data.error, "skill_tool_denied");
  assert.deepEqual((await bob.api("personal-skills", { operation: "tool-audit" }, b)).data.audit, []);
  assert.equal((await alice.api("personal-skills", { operation: "tool-audit" }, a)).data.audit[0].state, "denied");
  const runFeedback = { operation: "run-feedback", id: skillId, runId: execution.run.id,
    expected: execution.run.updated, outcome: "helpful", text: "بازخورد خصوصی" };
  assert.equal((await alice.api("personal-skills", runFeedback, a)).status, 200);
  for (const [api, auth] of [[bob.api, b], [creator, c]]) {
    assert.equal((await api("personal-skills", { operation: "timeline", id: skillId }, auth)).status, 404);
    assert.equal((await api("personal-skills", runFeedback, auth)).status, 404);
  }
  assert.equal(calls, 1);
  const file = (await alice.api("documents", { operation: "add", name: "fixture.txt", content: "YWJj" }, a)).data.files[0];
  assert.equal((await bob.api("documents?id=" + file.id, undefined, b)).status, 404);
  assert.equal((await alice.api("documents?id=" + file.id, undefined, a)).data.toString(), "abc");
  assert.equal((await alice.api("meetings", undefined, a)).status, 403);
  const schedule = { operation: "schedule", projectId: project.id, due: Date.now() + 60_000, cadence: "once" };
  assert.equal((await alice.api("workflows", schedule, a)).data.error, "plan_required");
  assert.equal((await bob.api("entitlement", undefined, b)).data.plan, "free");
  const enrollment = new DatabaseSync(join(alice.dir, "gate.sqlite"));
  const codes = openPlanCodes(enrollment, openEntitlements(enrollment));
  const issued = codes.issue({ account: "alice", plan: "pro", term: "monthly", date: future });
  enrollment.close();
  assert.equal(issued.status, 201);
  assert.equal((await bob.api("subscription", { code: issued.code }, b)).status, 400);
  const granted = await alice.api("subscription", { code: issued.code }, a);
  assert.equal(granted.status, 200);
  assert.equal(granted.data.membership.term, "monthly");
  assert.equal((await alice.api("subscription", { code: issued.code }, a)).status, 400);
  assert.equal(override(bob, "set", "ultra", "annual", future).term, "annual");
  assert.equal((await alice.api("meetings", undefined, a)).status, 200);
  const privateMeeting = {
    operation: "create", title: "جلسهٔ خصوصی", project: project.id,
    mode: "observer", participants: 1, retention: 7,
  };
  const record = (await alice.api("meetings", privateMeeting, a)).data.meeting;
  assert.equal((await bob.api("meetings?id=" + record.id, undefined, b)).status, 404);
  assert.equal((await alice.api("meetings", { operation: "start", id: record.id, consent: true }, a)).status, 200);
  const audio = { operation: "start", id: record.id, consent: true, mime: "audio/webm;codecs=opus" };
  const pro = (await alice.api("entitlement", undefined, a)).data;
  const ultra = (await bob.api("entitlement", undefined, b)).data;
  assert.equal(pro.limits.meetingAudioBytes, 16 * 1024 * 1024);
  assert.equal(ultra.limits.meetingAudioBytes, 32 * 1024 * 1024);
  const take = await alice.api("meeting-audio", audio, a);
  assert.equal(take.status, 201);
  assert.equal((await bob.api("meeting-audio", audio, b)).status, 404);
  const job = (await alice.api("workflows", schedule, a)).data.workflows[0];
  assert.equal((await bob.api("workflows", schedule, b)).status, 404);
  assert.equal((await bob.api("workflows", { operation: "cancel", id: job.id }, b)).status, 404);
  assert.deepEqual((await bob.api("documents", undefined, b)).data.files, []);

  const store = new DatabaseSync(join(alice.dir, "gate.sqlite"));
  const seed = store.prepare(`INSERT INTO meeting_audio (id,meeting,state,consent,deadline,lease,bytes)
    VALUES (?,?,'stopped',1,1,1,?)`);
  seed.run("fixture-pro-1", record.id, 8 * 1024 * 1024);
  seed.run("fixture-pro-2", record.id, 8 * 1024 * 1024 - 3);
  const quotaPacket = { operation: "chunk", id: take.data.id, seq: 0, elapsed: 1, data: "GkXfowA=" };
  assert.equal((await alice.api("meeting-audio", quotaPacket, a)).data.error, "meeting_audio_limit");
  store.exec("DELETE FROM meeting_audio WHERE id LIKE 'fixture-pro-%'");
  assert.equal((await alice.api("meeting-audio", quotaPacket, a)).status, 200);
  const aliceId = store.prepare("SELECT id FROM users WHERE name='alice'").get().id;
  openConversations(store).record(aliceId, "سؤال آزمایشی", "پاسخ جدا");
  assert.throws(() => store.exec("UPDATE users SET role='creator'"), /customer account mismatch/);
  store.close();
  assert.equal((await alice.api("conversation", undefined, a)).data.turns[0].reply, "پاسخ جدا");
  assert.deepEqual((await bob.api("conversation", undefined, b)).data.turns, []);
  assert.deepEqual((await creator("conversation", undefined, c)).data.turns.map(({ reply }) => reply), ["پاسخ آزمایشی"]);

  assert.equal((await bob.api("entitlement", { plan: "free" }, b)).status, 404);
  for (let index = 0; index < 5; index++) {
    const result = await alice.api("actions", { ...create, input: { name: "Project " + index } }, a);
    assert.equal(result.status, 200);
  }
  assert.equal(override(alice, "set", "free", "monthly", future).plan, "free");
  assert.equal((await alice.api("meetings?id=" + record.id, undefined, a)).status, 403);
  assert.equal((await alice.api("meeting-pipeline", {
    operation: "validate_audio", id: record.id, take: take.data.id,
  }, a)).status, 403);
  assert.equal((await alice.api("meeting-audio", {
    operation: "chunk", id: take.data.id, seq: 0, elapsed: 1, data: "GkXfowA=",
  }, a)).status, 403);
  assert.equal((await alice.api("actions", { ...create, input: { name: "Over quota" } }, a)).data.error, "project_cap");
  assert.equal((await alice.api("actions", undefined, a)).data.projects.length, 6);
  const fullFile = { operation: "add", name: "too-much.txt", content: Buffer.alloc(1048576, 97).toString("base64") };
  assert.equal((await alice.api("documents", fullFile, a)).data.error, "file_cap");
  assert.equal((await alice.api("workflows", schedule, a)).data.error, "plan_required");
  for (let index = 0; index < 24; index++)
    assert.equal((await alice.api("memory", { operation: "add", text: "Note " + index }, a)).status, 200);
  assert.equal((await alice.api("memory", { operation: "add", text: "Over quota" }, a)).data.error, "note_cap");
  assert.equal(override(bob, "suspend").status, "suspended");
  assert.equal((await bob.api("session", undefined, b)).status, 401);
  assert.equal((await bob.api("login", { name: "bobby", password })).status, 401);
  assert.equal(override(bob, "restore").status, "active");
  assert.equal((await bob.api("session", undefined, b)).status, 401);
  const renewed = await login(bob.api, "bobby");
  const bobStore = new DatabaseSync(join(bob.dir, "gate.sqlite"));
  bobStore.exec("UPDATE customer_entitlement SET expires=1");
  assert.equal((await bob.api("session", undefined, renewed)).status, 401);
  assert.equal(override(bob, "set", "ultra", "annual", future).status, "active");
  assert.equal((await bob.api("session", undefined, renewed)).status, 401);
  const reissued = await login(bob.api, "bobby");
  assert.equal(override(bob, "revoke").status, "revoked");
  assert.equal((await bob.api("session", undefined, reissued)).status, 401);
  assert.equal(bobStore.prepare("SELECT count(*) AS count FROM customer_entitlement_audit").get().count, 5);
  bobStore.close();

  assert.throws(() => openStore(alice.dir, null), /different runtime/);
  assert.throws(() => openStore(alice.dir, { origin: bob.env.JARVIS_ORIGIN, account: "bobby" }), /different runtime/);
  assert.throws(() => openStore(creatorDir, { origin: alice.env.JARVIS_ORIGIN, account: "alice" }), /fresh state/);
  const snapshot = join(root, "snapshot");
  const restored = join(root, "restored");
  await copyState(alice.dir, snapshot);
  await copyState(snapshot, restored, true);
  assert.throws(() => openStore(restored, { origin: bob.env.JARVIS_ORIGIN, account: "bobby" }), /different runtime/);
  const checked = openStore(restored, { origin: alice.env.JARVIS_ORIGIN, account: "alice" });
  assert.equal(checked.prepare("SELECT COUNT(*) AS count FROM sessions").get().count, 0);
  assert.equal(checked.prepare("SELECT COUNT(*) AS count FROM private_documents").get().count, 1);
  assert.equal(checked.prepare("SELECT state FROM meeting_audio WHERE id=?").get(take.data.id).state, "interrupted");
  const routeDir = join(root, "tenant-upstream");
  await mkdir(routeDir, { mode: 0o700 });
  const tenantSocket = join(routeDir, "gateway.sock");
  const tenantToken = randomUUID();
  let tenantCalls = [];
  const tenantGateway = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    tenantCalls.push({ credential: req.headers.authorization, model: req.headers["x-openclaw-model"],
      input: JSON.parse(Buffer.concat(chunks)) });
    res.end(JSON.stringify({ status: "completed", usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 },
      output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "پاسخ شبیه‌ساز محلی" }] }] }));
  }).listen(tenantSocket);
  await once(tenantGateway, "listening");
  await chmod(tenantSocket, 0o600);
  t.after(() => new Promise((resolve) => tenantGateway.close(resolve)));
  const profilePath = join(routeDir, "profile.json");
  const policyFile = join(routeDir, "policy.json");
  const tenantTokenFile = join(routeDir, "token");
  const gatewayProfile = { account: "tenant", origin: "https://tenant.example.invalid", socket: tenantSocket,
    tokenFile: tenantTokenFile, policyFile };
  const fixtureModel = "fixture/persian";
  const writePrivate = (path, data) => writeFile(path, data, { mode: 0o600 });
  await writePrivate(tenantTokenFile, tenantToken);
  await writePrivate(profilePath, JSON.stringify(gatewayProfile));
  await writePrivate(policyFile, JSON.stringify({
    dailyTokens: 5000, dailySpendMicros: 0,
    catalog: { models: [{ key: fixtureModel, available: true, input: "text", contextWindow: 1024 }] },
    routes: [{ id: "approved", model: fixtureModel, authentication: "api-key", languages: ["fa", "en"],
      cost: "free", priority: 1, maxOutputTokens: 64, tasks: ["chat"], allowedPlans: ["pro", "ultra"], dailyRequests: 1,
      verification: { authentication: true, eligibility: true, noCharge: true, gatewayFallbacksDisabled: true },
      review: { accountScope: true, dataRetention: true, quota: true, effectiveToolPolicy: true,
        expires: Date.now() + 86400000 } }],
  }));
  const tenant = await customer("tenant", profilePath);
  const otherTenant = await customer("other", profilePath);
  const current = await login(tenant.api, "tenant");
  const otherSession = await login(otherTenant.api, "other");
  const ask = { message: "سلام", routing: { strategy: "manual", routeId: "approved" } };
  assert.equal((await tenant.api("chat", ask, current)).data.error, "no_model");
  assert.equal((await otherTenant.api("chat", ask, otherSession)).status, 403);
  assert.equal(tenantCalls.length, 0);
  override(tenant, "set", "pro", "monthly", future);
  const active = await login(tenant.api, "tenant");
  const entitlement = (await tenant.api("entitlement", undefined, active)).data;
  assert.equal(entitlement.intelligence.models[0].id, "approved");
  assert.ok(!JSON.stringify(entitlement).includes(tenantToken));
  assert.equal((await tenant.api("models", undefined, active)).status, 403);
  const { thread } = (await tenant.api("conversations", { operation: "create", title: "Tenant thread" }, active)).data;
  assert.equal((await otherTenant.api("conversation?thread=" + thread.id, undefined, otherSession)).status, 404);
  assert.equal((await tenant.api("chat", { ...ask, threadId: thread.id }, active)).status, 200);
  assert.equal(tenantCalls.length, 1);
  assert.equal(tenantCalls[0].credential, "Bearer " + tenantToken);
  assert.equal(tenantCalls[0].model, fixtureModel);
  assert.equal(tenantCalls[0].input.user, "shadverse-customer:tenant:thread:" + thread.id);
  assert.equal((await tenant.api("chat", ask, active)).data.error, "route_quota");
  assert.equal((await tenant.api("conversation?thread=" + thread.id, undefined, active)).data.turns.length, 1);
  override(tenant, "set", "free", "monthly", future);
  const downgraded = await login(tenant.api, "tenant");
  assert.equal((await tenant.api("chat", ask, downgraded)).data.error, "no_model");
  assert.equal(calls, 1);
  checked.close();
});
