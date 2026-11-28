import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";

test("device and skill inventory use distinct fixed OpenClaw calls and account permissions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-devices-"));
  const runtime = await mkdtemp(join(tmpdir(), "jarvis-inventory-"));
  const skillState = await mkdtemp(join(tmpdir(), "jarvis-skills-"));
  const skillConfig = join(skillState, "openclaw.json");
  const skillPort = 20485;
  const skillProfile = { gateway: { port: skillPort, bind: "loopback", mode: "local", auth: { mode: "token" } } };
  await writeFile(skillConfig, JSON.stringify(skillProfile), { mode: 0o600 });
  const mcpState = await mkdtemp(join(tmpdir(), "jarvis-mcp-"));
  const mcpConfig = join(mcpState, "openclaw.json");
  const configMcp = (url) => ({ mcp: { servers: { "reviewed-catalog": { transport: "streamable-http", url } } } });
  await writeFile(mcpConfig, JSON.stringify(configMcp("http://127.0.0.1:20486/mcp")), { mode: 0o600 });
  const actionState = await mkdtemp(join(tmpdir(), "jarvis-action-"));
  const actionPort = 20488;
  await writeFile(join(actionState, "openclaw.json"), JSON.stringify({
    gateway: { ...skillProfile.gateway, port: actionPort, nodes: { pluginTools: { enabled: false } } },
  }), { mode: 0o600 });
  const db = openStore(dir);
  const password = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  await addUser(db, "other", password, "member", invite(db));
  const nodePort = 20484;
  const cli = join(runtime, "openclaw-fixture");
  await writeFile(
    join(runtime, "openclaw.json"),
    JSON.stringify({
      gateway: { port: nodePort, bind: "loopback", mode: "local", auth: { mode: "token" } },
    }),
    { mode: 0o600 },
  );
  await writeFile(
    cli,
    "#!" +
      process.execPath +
      "\n" +
      `
const fs = require("node:fs"), path = require("node:path"), args = process.argv.slice(2);
if (process.env.OPENCLAW_GATEWAY_TOKEN) process.exit(2);
if (args[0] === "mcp") {
  if (args.join(" ") !== "mcp probe reviewed-catalog --json") process.exit(5);
  fs.appendFileSync(path.join(process.env.OPENCLAW_STATE_DIR, "calls"), "mcp.probe");
  console.log(JSON.stringify({
    servers: { "reviewed-catalog": { launch: "private-url", tools: 1 } },
    tools: ["fixture__private"],
    diagnostics: [],
  }));
  process.exit(0);
}
if (args.slice(0,2).join(" ") !== "gateway call") process.exit(2);
if (args[2] === "skills.status") {
  if (args[4] !== "20485" || JSON.parse(args.at(-1)).agentId !== "inventory") process.exit(4);
  fs.appendFileSync(path.join(process.env.OPENCLAW_STATE_DIR, "calls"), "skills.status");
  console.log(JSON.stringify({
    workspaceDir: "/private/runtime",
    skills: [
      { skillKey: "calendar", name: "calendar", eligible: true, bundled: false, clawhub: { valid: true, installedVersion: "2.0.0", fileTreeSha256: "a".repeat(64) }, filePath: "/private/skill", description: "private metadata" },
      { skillKey: "documents", name: "documents", platformIncompatible: true, eligible: false, bundled: true },
      { skillKey: "imports", name: "imports", disabled: true, eligible: false },
    ],
  }));
  process.exit(0);
}
if (args[4] === "20488") {
  const params = JSON.parse(args.at(-1));
  if (params.nodeId !== "desk") process.exit(8);
  fs.appendFileSync(path.join(process.env.OPENCLAW_STATE_DIR, "calls"), JSON.stringify([args[2],params])+"\\n");
  if (args[2] === "node.describe") {
    console.log(JSON.stringify({ nodeId: "desk", platform: "windows", connected: true, paired: true, commands: ["system.notify"] }));
  } else if (args[2] === "node.invoke") {
    console.log(JSON.stringify({ ok: true, nodeId: "desk", command: "system.notify", payload: "private" }));
  } else process.exit(9);
  process.exit(0);
}
const id = args.includes("--params") ? JSON.parse(args.at(-1)).nodeId : null;
fs.appendFileSync(path.join(process.env.OPENCLAW_STATE_DIR, "calls"), JSON.stringify([args[2], id])+"\\n");
const first = { nodeId:"desk", platform:"Windows", version:"2026.11", paired:true, connected:true, privateIp:"sensitive", commands:["system.run"] };
const out = args[2] === "node.list" ? { nodes:[first, {...first,nodeId:"ungranted"}] } :
  args[2] === "node.describe" && id === "desk" ? first : null;
if (!out) process.exit(3);
setTimeout(() => console.log(JSON.stringify(out)), id ? 150 : 0);
`,
    { mode: 0o700 },
  );
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + port;
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      JARVIS_ORIGIN: origin,
      JARVIS_STATE: dir,
      JARVIS_DEVICES_OPENCLAW: cli,
      JARVIS_DEVICES_STATE: runtime,
      JARVIS_DEVICES_PORT: String(nodePort),
      JARVIS_DEVICES_ADMIN: "creator",
      JARVIS_SESSION_ADMIN: "creator",
      JARVIS_DEVICE_ACTIONS_OPENCLAW: cli,
      JARVIS_DEVICE_ACTIONS_STATE: actionState,
      JARVIS_DEVICE_ACTIONS_PORT: String(actionPort),
      JARVIS_MCP_OPENCLAW: cli,
      JARVIS_MCP_STATE: mcpState,
      JARVIS_MCP_CREATOR: "creator",
      JARVIS_SKILLS_OPENCLAW: cli,
      JARVIS_SKILLS_STATE: skillState,
      JARVIS_SKILLS_PORT: String(skillPort),
      JARVIS_SKILLS_AGENT: "inventory",
      JARVIS_SKILLS_ADMIN: "creator",
      OPENCLAW_GATEWAY_TOKEN: "must-not-reach-child",
    },
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
    db.close();
    await rm(dir, { recursive: true, force: true });
    await rm(actionState, { recursive: true, force: true });
    await rm(runtime, { recursive: true, force: true });
    await rm(skillState, { recursive: true, force: true });
    await rm(mcpState, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), exit.then(() => assert.fail("App exited"))]);
  const post = (path, body, headers) =>
    fetch(origin + "/api/" + path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const login = async (name) => {
    const response = await post("login", { name, password });
    assert.equal(response.status, 200);
    return {
      Cookie: response.headers.get("set-cookie").split(";")[0],
      "X-CSRF-Token": (await response.json()).csrf,
    };
  };
  const get = (headers, id = "", signal) => fetch(origin + "/api/devices" + id, { headers, signal });
  const creator = await login("creator"),
    member = await login("member"),
    other = await login("other");
  const inspect = (headers, query = "") => fetch(origin + "/api/skills" + query, { headers });
  for (const [headers, state] of [[undefined, "sign_in"], [member, "permission"], [creator, "local"]]) {
    const result = await (await fetch(origin + "/api/guide", { headers })).json();
    assert.equal(result.availability.skills, state);
    assert.ok(!JSON.stringify(result).includes("calendar"));
  }

  assert.equal((await inspect()).status, 401);
  assert.equal((await inspect(member)).status, 403);
  assert.equal((await inspect(creator, "?agent=other")).status, 400);
  assert.equal((await post("skills", { operation: "enable" }, creator)).status, 404);
  await assert.rejects(readFile(join(skillState, "calls")), { code: "ENOENT" });
  assert.deepEqual(await (await inspect(creator)).json(), {
    available: true,
    skills: [
      { id: "calendar", name: "calendar", status: "eligible", bundled: false, version: "2.0.0", digest: "a".repeat(64) },
      { id: "documents", name: "documents", status: "incompatible", bundled: true, version: null },
      { id: "imports", name: "imports", status: "disabled", bundled: false, version: null },
    ],
  });
  const skillReview = (body, headers = creator) => post("skills/review", body, headers);
  const pin = { operation: "review", skill: "calendar", version: "2.0.0", digest: "a".repeat(64), permissions: ["workspace.read_owned"] };
  assert.equal((await skillReview(pin, member)).status, 403);
  assert.equal((await skillReview({ ...pin, permissions: ["shell"] })).status, 400);
  assert.equal((await skillReview({ ...pin, version: "2.1.0" })).status, 409);
  const approvedSkill = await (await skillReview(pin)).json();
  assert.equal(approvedSkill.execution, "disabled");
  assert.equal(approvedSkill.reviews[0].digest, pin.digest);
  assert.equal((await skillReview({ ...pin, operation: "execute" })).status, 400);
  const revokedSkill = await (await skillReview({ operation: "revoke", skill: "calendar" })).json();
  assert.ok(revokedSkill.reviews[0].revoked);
  assert.equal((await skillReview(pin)).status, 200);
  assert.equal((await post("guardian", { operation: "pause", target: "skill_review" }, creator)).status, 200);
  const paused = await fetch(origin + "/api/skills/review", { headers: creator });
  assert.ok((await paused.json()).reviews[0].revoked);
  assert.equal((await skillReview(pin)).status, 503);
  await writeFile(skillConfig, JSON.stringify({ gateway: { ...skillProfile.gateway, bind: "lan" } }));
  assert.equal((await inspect(creator)).status, 503);
  assert.equal((await readFile(join(skillState, "calls"), "utf8")).trim(), "skills.status".repeat(4));
  const mcp = (operation, headers, scope = "catalog:probe") =>
    post("integrations", { operation, connector: "mcp", scope }, headers);
  const readMcp = (result) => result.connectors.find(({ id }) => id === "mcp");
  const status = async (headers) => readMcp(await (await fetch(origin + "/api/integrations", { headers })).json());
  assert.equal((await status(member)).status, "unavailable");
  assert.equal((await status(creator)).status, "not_granted");
  assert.equal((await mcp("grant", member)).status, 403);
  assert.equal((await mcp("grant", { Cookie: creator.Cookie })).status, 403);
  assert.equal((await mcp("probe", creator)).status, 403);
  assert.equal((await mcp("grant", creator, "tools:call")).status, 400);
  await assert.rejects(readFile(join(mcpState, "calls")), { code: "ENOENT" });
  assert.equal((await mcp("grant", creator)).status, 200);
  assert.equal((await mcp("invoke", creator)).status, 400);
  const connected = readMcp(await (await mcp("probe", creator)).json());
  assert.deepEqual(Object.keys(connected).sort(), ["expires", "health", "id", "scopes", "status"]);
  assert.equal(connected.health, "reachable");
  assert.equal((await mcp("revoke", creator)).status, 200);
  assert.equal((await status(creator)).status, "revoked");
  assert.equal((await mcp("probe", creator)).status, 403);
  await mcp("grant", creator);
  db.exec("UPDATE mcp_probe_grants SET expires=1");
  assert.equal((await mcp("probe", creator)).status, 403);
  await mcp("grant", creator);
  await writeFile(mcpConfig, JSON.stringify(configMcp("http://127.0.0.1:20487/mcp")));
  assert.equal(readMcp(await (await mcp("probe", creator)).json()).health, "unavailable");
  assert.equal(await readFile(join(mcpState, "calls"), "utf8"), "mcp.probe");
  const command = (operation, headers, fields = {}) =>
    post("devices", { operation, id: "desk", ...fields }, headers);
  const info = { account: "member", label: "رایانهٔ کار", days: 2 };
  assert.equal((await get()).status, 401);
  assert.equal((await command("grant", other, info)).status, 403);
  assert.equal((await command("grant", { Cookie: creator.Cookie }, info)).status, 403);
  assert.equal((await command("grant", creator, info)).status, 200);
  assert.equal((await command("grant", creator, { ...info, account: "other" })).status, 409);
  assert.equal((await get(member, "?id=desk")).status, 404);
  assert.deepEqual((await (await get(member)).json()).nodes, []);
  assert.equal((await command("accept", other)).status, 404);
  await assert.rejects(readFile(join(runtime, "calls")), { code: "ENOENT" });
  assert.equal((await command("accept", member)).status, 200);
  const list = await (await get(member)).json();
  const visible = {
    id: "desk",
    label: info.label,
    connected: true,
    platform: "Windows",
    version: "2026.11",
  };
  assert.deepEqual(list.nodes, [visible]);
  assert.deepEqual((await (await get(other)).json()).grants, []);
  assert.deepEqual((await (await get(member, "?id=desk")).json()).node, visible);
  const race = get(member, "?id=desk");
  for (let attempt = 0; attempt < 50; attempt++) {
    const calls = await readFile(join(runtime, "calls"), "utf8");
    if (calls.trim().split("\n").length === 3) break;
    await new Promise((resolve) => setTimeout(resolve, 4));
  }
  assert.equal((await command("revoke", creator, info)).status, 200);
  assert.equal((await race).status, 404);
  assert.equal((await command("grant", creator, info)).status, 200);
  assert.equal((await command("accept", member)).status, 200);
  db.prepare("UPDATE device_inventory_grants SET expires=1").run();
  assert.equal((await get(member, "?id=desk")).status, 404);
  assert.equal((await command("invoke", member, { command: "system.run" })).status, 400);
  assert.deepEqual(
    (await readFile(join(runtime, "calls"), "utf8")).trim().split("\n").map(JSON.parse),
    [
      ["node.list", null],
      ["node.describe", "desk"],
      ["node.describe", "desk"],
    ],
  );
  const act = (body, headers = member) => post("device-actions", body, headers);
  const preview = { operation: "preview", device: "desk", capability: "system.notify" };
  assert.equal((await act(preview)).status, 404);
  assert.equal((await command("grant", creator, { ...info, notify: true })).status, 200);
  assert.equal((await command("accept", member)).status, 400);
  assert.equal((await command("accept", member, { notify: true })).status, 200);
  assert.equal((await act(preview, { Cookie: member.Cookie })).status, 403);
  assert.equal((await act(preview, other)).status, 404);
  assert.equal((await act({ ...preview, capability: "system.run" })).status, 400);
  await assert.rejects(readFile(join(actionState, "calls")), { code: "ENOENT" });
  const plan = (await (await act(preview)).json()).plan;
  const confirm = { operation: "confirm", id: plan.id };
  const newSession = await login("member");
  assert.equal((await act(confirm, newSession)).status, 404);
  const results = await Promise.all([act(confirm), act(confirm)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 404]);
  assert.deepEqual(await results.find(({ status }) => status === 200).json(), { outcome: "acknowledged" });
  assert.equal((await act(confirm)).status, 404);
  const forwarded = (await readFile(join(actionState, "calls"), "utf8")).trim().split("\n").map(JSON.parse);
  assert.deepEqual(forwarded, [
    ["node.describe", { nodeId: "desk" }],
    ["node.describe", { nodeId: "desk" }],
    ["node.invoke", {
      nodeId: "desk", command: "system.notify",
      params: {
        title: "SHADVERSE JARVIS", body: "Notification test requested from your account.",
        priority: "passive", delivery: "system",
      },
      idempotencyKey: plan.id, timeoutMs: 2500,
    }],
  ]);
  assert.deepEqual(db.prepare("SELECT outcome FROM device_action_audit").get().outcome, "acknowledged");

  const guardPlan = (await (await act(preview)).json()).plan;
  const guard = (operation) => post("guardian", { operation, target: "device_actions" }, creator);
  assert.equal((await guard("pause")).status, 200);
  assert.equal((await act({ operation: "confirm", id: guardPlan.id })).status, 503);
  assert.equal((await guard("resume")).status, 200);
  assert.equal((await act({ operation: "confirm", id: guardPlan.id })).status, 404);
  assert.equal((await readFile(join(actionState, "calls"), "utf8")).split("node.invoke").length, 2);
  const count = (await readFile(join(runtime, "calls"), "utf8")).trim().split("\n").length;
  const cancelInventory = new AbortController();
  const canceledRead = assert.rejects(get(member, "?id=desk", cancelInventory.signal), { name: "AbortError" });
  for (let attempt = 0; attempt < 50; attempt++) {
    if ((await readFile(join(runtime, "calls"), "utf8")).trim().split("\n").length > count) break;
    await new Promise((resolve) => setTimeout(resolve, 4));
  }
  assert.ok((await readFile(join(runtime, "calls"), "utf8")).trim().split("\n").length > count);
  cancelInventory.abort();
  await canceledRead;
  assert.equal((await get(member, "?id=desk")).status, 200);
});
