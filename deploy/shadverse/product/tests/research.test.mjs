import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, invite, openStore } from "../auth.mjs";
import { openResearch } from "../research.mjs";

test("Creator research invokes only approved read tools and keeps sources session-bound", async (t) => {
  const state = await mkdtemp(join(tmpdir(), "jarvis-research-"));
  const token = randomUUID(),
    mainToken = randomUUID(),
    password = randomUUID();
  const db = openStore(state);
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  db.close();
  const requests = [];
  let provider = "approved-fixture", finalUrl = "https://example.org/reference", hold = false, abandoned = false;
  const upstream = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    requests.push({ path: request.url, authorization: request.headers.authorization, body });
    if (hold) {
      response.on("close", () => { abandoned = true; });
      return;
    }
    const details =
      body.tool === "web_search"
        ? {
            kind: "results",
            provider,
            results: [
              {
                url: "https://example.org/reference#section",
                title: "مرجع آزمایشی",
                snippet: "گزیدهٔ ساختگی",
              },
              { url: "http://example.org/unencrypted", title: "Reject" },
              { url: "https://127.0.0.1/private", title: "Reject" },
              { url: "https://example.org/reference", title: "Duplicate" },
              { url: "https://example.net/second", title: "Second" },
            ],
            externalContent: { untrusted: true, wrapped: true, source: "web_search" },
          }
        : {
            status: 200,
            finalUrl,
            text: "<script>literal source</script>",
            truncated: true,
            externalContent: { untrusted: true, wrapped: true, source: "web_fetch" },
          };
    response.end(JSON.stringify({ ok: true, result: { details } }));
  }).listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const origin = "http://localhost:" + port;
  const put = async (name, value) => {
    const path = join(state, name);
    await writeFile(path, value, { mode: 0o600 });
    return path;
  };
  const main = { port: 18080, token: mainToken };
  assert.equal(await openResearch(main, port, ""), null);
  const snapshot = JSON.stringify({
    gateway: { port: upstream.address().port, bind: "loopback", auth: { mode: "token" } },
    agents: { list: [{ id: "research" }] },
    tools: { allow: ["web_search", "web_fetch"], web: { fetch: { maxRedirects: 0, cacheTtlMinutes: 0 } } },
  });
  const config = {
    configFile: await put("runtime.json", snapshot),
    configSha256: createHash("sha256").update(snapshot).digest("hex"),
    port: upstream.address().port,
    tokenFile: await put("research.token", token),
    provider, dailyRequests: 8,
    expires: Date.now() + 60_000,
    evidence: {
      officialAuth: true,
      zeroMarginalCost: true,
      noPaidFallbacks: true,
      restrictedRuntime: true,
      privateIngress: true, retentionReviewed: true, quotaVerified: true, directGuardedFetch: true,
    },
  };
  await assert.rejects(
    openResearch(
      main,
      port,
      await put(
        "bad.json",
        JSON.stringify({ ...config, evidence: { ...config.evidence, zeroMarginalCost: false } }),
      ),
    ),
    /Invalid research admission/,
  );
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      JARVIS_ORIGIN: origin,
      JARVIS_STATE: state,
      JARVIS_GATEWAY_CREATOR: "creator",
      JARVIS_GATEWAY_PORT: String(main.port),
      JARVIS_GATEWAY_TOKEN_FILE: await put("main.token", mainToken),
      JARVIS_RESEARCH_POLICY_FILE: await put("research.json", JSON.stringify(config)),
    },
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
    await new Promise((resolve) => upstream.close(resolve));
    await rm(state, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), exit.then(() => assert.fail("App exited"))]);
  const post = (path, body, headers, signal) =>
    fetch(origin + "/api/" + path, {
      method: "POST",
      signal,
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const login = async (name) => {
    const response = await post("login", { name, password });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.research, name === "creator");
    assert.ok(!JSON.stringify(data).includes(token));
    return { Cookie: response.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": data.csrf };
  };
  const creator = await login("creator");
  const member = await login("member");
  const search = { operation: "search", query: "راهنمای آزمایشی" };
  assert.equal((await post("research", search)).status, 401);
  assert.equal((await post("research", search, member)).status, 403);
  assert.equal((await post("research", { ...search, tool: "browser" }, creator)).status, 400);
  assert.equal((await post("research", { ...search, query: token }, creator)).status, 400);
  assert.equal(requests.length, 0);
  assert.equal((await post("guardian", { operation: "pause", target: "research" }, creator)).status, 200);
  assert.deepEqual(await (await post("research", search, creator)).json(), { error: "feature_paused" });
  assert.equal((await post("guardian", { operation: "resume", target: "research" }, creator)).status, 200);
  const found = await post("research", search, creator);
  assert.equal(found.status, 200);
  const { sources, checkedAt } = await found.json();
  assert.ok(checkedAt > 0);
  assert.deepEqual(
    sources.map(({ url }) => url),
    ["https://example.org/reference", "https://example.net/second"],
  );
  const history = (headers, suffix = "") => fetch(origin + "/api/research/history" + suffix, { headers });
  assert.equal((await history()).status, 401);
  assert.equal((await history(member)).status, 403);
  const afterSignIn = await login("creator");
  const historyResponse = await history(afterSignIn);
  assert.equal(historyResponse.status, 200);
  const [{ id: historyId, ...saved }] = (await historyResponse.json()).history;
  assert.ok(Number.isSafeInteger(historyId));
  assert.deepEqual(saved, { projectId: null,
    searched: checkedAt, query: search.query, citations: sources.map(({ title, url }) => ({ title, url })),
  });
  assert.equal((await post("research/history", { operation: "clear" }, { Cookie: creator.Cookie })).status, 403);
  const read = { operation: "read", id: sources[0].id };
  assert.equal((await post("research", read, await login("creator"))).status, 404);
  assert.equal(
    (await post("research", { ...read, url: "https://example.com" }, creator)).status,
    400,
  );
  const result = await post("research", read, creator);
  assert.equal(result.status, 200);
  const source = (await result.json()).source;
  assert.equal(source.excerpt, "<script>literal source</script>");
  assert.equal(source.verified, true);
  assert.equal((await post("research", read, creator)).status, 200);
  assert.deepEqual(
    requests.map(({ path, authorization, body }) => [path, authorization, body]),
    [
      [
        "/tools/invoke",
        "Bearer " + token,
        { tool: "web_search", agentId: "research", args: { query: search.query, count: 4 } },
      ],
      [
        "/tools/invoke",
        "Bearer " + token,
        {
          tool: "web_fetch",
          agentId: "research",
          args: { url: sources[0].url, maxChars: 6000, extractMode: "text" },
        },
      ],
    ],
  );
  provider = "unapproved-fixture";
  assert.equal((await post("research", search, creator)).status, 502);
  await writeFile(config.configFile, snapshot + "\n");
  assert.equal((await post("research", search, creator)).status, 503);
  assert.equal(requests.length, 3);
  assert.equal((await post("research/history", { operation: "clear" }, creator)).status, 200);
  assert.deepEqual((await (await history(creator)).json()).history, []);
  assert.equal(requests.length, 3);

  await writeFile(config.configFile, snapshot);
  provider = config.provider;
  const reset = openStore(state);
  t.after(() => reset.close());
  reset.exec("DELETE FROM attempts");
  const own = await post("actions", { action: "project.create", input: { name: "Research Project" } }, creator);
  const other = await post("actions", { action: "project.create", input: { name: "Other Project" } }, member);
  const { project } = await own.json();
  const { project: outside } = await other.json();
  const originalCount = requests.length;
  assert.equal((await post("research", { ...search, query: "bad\nquery" }, creator)).status, 400);
  assert.equal((await post("research", { ...search, projectId: outside.id }, creator)).status, 404);
  assert.equal(requests.length, originalCount);
  const result2 = await post("research", { operation: "search", query: "English source", projectId: project.id }, creator);
  const projectResults = (await result2.json()).sources;
  assert.equal(result2.status, 200);
  finalUrl = "https://example.net/unreviewed";
  const redirected = await post("research", { operation: "read", id: projectResults[0].id }, creator);
  assert.equal(redirected.status, 502);
  assert.deepEqual(await redirected.json(), { error: "research_source_unavailable" });
  const scoped = (await (await history(creator, "?project=" + project.id)).json()).history;
  assert.deepEqual(scoped.map(({ projectId, query }) => [projectId, query]), [[project.id, "English source"]]);
  assert.equal((await history(creator, "?project=" + outside.id)).status, 404);
  assert.equal((await post("research/history", { operation: "delete", id: scoped[0].id }, member)).status, 403);
  assert.equal((await post("research/history", { operation: "delete", id: scoped[0].id }, creator)).status, 200);

  hold = true;
  const cancel = new AbortController();
  const before = requests.length;
  const active = assert.rejects(post("research", { ...search, query: "Cancel fixture" }, creator, cancel.signal), { name: "AbortError" });
  for (let i = 0; i < 40 && requests.length === before; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requests.length, before + 1);
  cancel.abort();
  await active;
  for (let i = 0; i < 40 && !abandoned; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(abandoned, true);
  const timeout = await post("research", { ...search, query: "Timeout fixture" }, creator);
  assert.equal(timeout.status, 504);
  assert.equal((await timeout.json()).error, "research_timeout");
  assert.deepEqual((await (await history(creator)).json()).history, []);
  hold = false;
  assert.equal((await post("research", { ...search, query: "Allowed after timeout" }, creator)).status, 200);
  assert.equal((await post("research", search, creator)).status, 429);

  const chrome = process.env.CHROMIUM || "/usr/bin/chromium";
  assert.ok(existsSync(chrome));
  const requireUI = createRequire(new URL("../../../../ui/package.json", import.meta.url));
  const browser = await requireUI("playwright").chromium.launch({ executablePath: chrome });
  try {
    reset.exec("DELETE FROM attempts; DELETE FROM research_usage");
    finalUrl = "https://example.org/reference";
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true });
    await page.goto(origin + "/login");
    await page.locator('#auth [name="name"]').fill("creator");
    await page.locator('#auth [name="password"]').fill(password);
    await page.locator('#auth [type="submit"]').click();
    await page.locator(".mobilemenu").click();
    await page.locator('nav [data-action="research"]').click();
    await page.locator("#research-project").selectOption(project.id);
    await page.locator("#research-query").fill("منابع فارسی");
    await page.locator('[data-action="research-search"]').click();
    const link = page.locator('a[href="https://example.org/reference"]');
    await link.waitFor();
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    await page.getByText(/صفحه هنوز خوانده نشده/u).first().waitFor();
    await page.locator('[data-action^="research-read-"]').first().click();
    await page.getByText(/دسترسی به همین نشانی تأیید شد/u).waitFor();
    await page.locator('[data-action="research-history-load"]').click();
    await page.getByText("منابع فارسی", { exact: true }).waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator('[data-action^="research-history-delete-"]').click();
    await page.getByText("تاریخچه خالی است.", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});
