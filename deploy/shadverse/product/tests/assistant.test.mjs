import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { addUser, invite, openStore } from "../auth.mjs";

test(
  "The application session is the only browser admission to the private Creator assistant",
  { timeout: 30000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "jarvis-assistant-"));
    const db = openStore(dir);
    const token = randomBytes(150).toString("hex");
    const tokenFile = join(dir, "gateway-token");
    await writeFile(tokenFile, token, { mode: 0o600 });
    const password = randomUUID();
    for (const [name, role] of [
      ["creator", "creator"],
      ["other-creator", "creator"],
      ["member", "member"],
    ]) {
      if (role === "member") {
        assert.ok(await addUser(db, name, password, role, invite(db)));
      } else assert.ok(await addUser(db, name, password, role));
    }
    const requests = [];
    let failUpstream = false;
    let upstreamCanceled = false;
    let denyAnonymous = true;
    const gateway = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      requests.push({
        path: req.url,
        headers: req.headers,
        body: JSON.parse(Buffer.concat(chunks)),
      });
      res.setHeader("Content-Type", "application/json");
      if (!Object.hasOwn(requests.at(-1).body, "input")) {
        if (!req.headers.authorization && denyAnonymous) {
          res.statusCode = 401;
          res.end("{}");
        } else if (req.headers.authorization && req.headers.authorization !== "Bearer " + token) {
          res.statusCode = 401;
          res.end(JSON.stringify({ error: token }));
        } else {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: { type: "invalid_request_error" } }));
        }
      } else if (failUpstream) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: token }));
      } else if (requests.at(-1).body.stream) {
        const input = requests.at(-1).body.input;
        res.setHeader("Content-Type", "text/event-stream");
        const event = (type, data) =>
          res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
        event("response.output_text.delta", { delta: "متن " });
        if (input === "لغو جریان") {
          res.on("close", () => {
            upstreamCanceled = true;
          });
        } else if (input === "آزمون بخش‌بندی") {
          event("response.output_text.delta", { delta: token.slice(0, 31) });
          event("response.output_text.delta", { delta: token.slice(31) });
          res.end();
        } else {
          event("response.output_text.delta", { delta: "پیوسته" });
          event("response.completed", {
            response: {
              status: "completed",
              usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 },
              output: [
                {
                  type: "message",
                  role: "assistant",
                  content: [{ type: "output_text", text: "متن پیوسته" }],
                },
              ],
            },
          });
          res.end("data: [DONE]\n\n");
        }
      } else {
        res.end(
          JSON.stringify({
            status: "completed",
            output: [
              {
                type: "message",
                role: "assistant",
                content: [{ type: "output_text", text: "پاسخ آزمایشی" }],
              },
            ],
          }),
        );
      }
    }).listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const reserve = createServer().listen(0, "127.0.0.1");
    await once(reserve, "listening");
    const port = reserve.address().port;
    await new Promise((resolve) => reserve.close(resolve));
    const origin = "http://localhost:" + port;
    const env = {
      ...process.env,
      PORT: String(port),
      JARVIS_STATE: dir,
      JARVIS_ORIGIN: origin,
      JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY: "1",
      JARVIS_GATEWAY_TOKEN_FILE: tokenFile,
      JARVIS_GATEWAY_PORT: String(gateway.address().port),
      JARVIS_GATEWAY_CREATOR: "creator",
      NODE_USE_ENV_PROXY: "1",
      HTTP_PROXY: "http://127.0.0.1:1",
      NO_PROXY: "",
      http_proxy: "http://127.0.0.1:1",
      no_proxy: "",
    };
    const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
      env,
    });
    const exit = once(server, "exit");
    t.after(async () => {
      server.kill();
      await exit;
      gateway.close();
      db.close();
      await rm(dir, { recursive: true, force: true });
    });
    await Promise.race([
      once(server.stdout, "data"),
      exit.then(() => {
        throw Error("Application exited");
      }),
    ]);
    const post = (route, body, headers = {}) =>
      fetch(origin + route, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      });
    const authorize = async (name) => {
      const response = await post("/api/login", { name, password });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("www-authenticate"), null);
      const data = await response.json();
      assert.equal(data.controlUI, undefined);
      assert.ok(!JSON.stringify(data).includes(token));
      return {
        data,
        headers: {
          Cookie: response.headers.get("set-cookie").split(";")[0],
          "X-CSRF-Token": data.csrf,
        },
      };
    };
    const body = {
      message: "سلام",
      model: "untrusted",
      user: "untrusted",
      tools: [{ type: "test" }],
    };
    const history = (headers, query = "") =>
      fetch(origin + "/api/conversation" + query, { headers });
    assert.equal((await post("/api/chat", body)).status, 401);
    assert.equal((await history()).status, 401);
    for (const name of ["member", "other-creator"]) {
      const { data, headers } = await authorize(name);
      assert.equal(data.chatAvailable, false);
      assert.equal((await post("/api/chat", body, headers)).status, 403);
    }
    const { data, headers } = await authorize("creator");
    assert.equal(data.chatAvailable, true);
    assert.equal(
      (await post("/api/chat", body, { ...headers, Origin: "https://other.invalid" })).status,
      403,
    );
    assert.equal((await post("/api/chat", body, { ...headers, "X-CSRF-Token": "" })).status, 403);
    assert.equal((await post("/api/chat", { message: " " }, headers)).status, 400);
    assert.equal((await post("/api/chat", { message: token }, headers)).status, 400);
    assert.equal(requests.length, 0);
    const response = await post("/api/chat", body, {
      ...headers,
      Authorization: "Basic unused",
      "x-openclaw-model": "untrusted",
    });
    assert.equal(response.status, 200);
    const completed = await response.json();
    assert.equal(completed.reply, "پاسخ آزمایشی");
    assert.equal(completed.turn.message, "سلام");
    assert.equal(completed.turn.reply, completed.reply);
    assert.equal(completed.turn.owner, undefined);
    assert.ok(!JSON.stringify(completed).includes(token));
    assert.equal(requests[0].path, "/v1/responses");
    assert.equal(requests[0].headers.authorization, "Bearer " + token);
    assert.equal(requests[0].headers.cookie, undefined);
    assert.equal(requests[0].headers["x-openclaw-model"], undefined);
    const { instructions, ...gatewayRequest } = requests[0].body;
    assert.match(instructions, /جارویس شادوِرس/u);
    assert.match(instructions, /authorized primary user/u);
    assert.deepEqual(gatewayRequest, {
      model: "openclaw:main",
      user: "shadverse-creator:creator",
      input: "سلام",
      max_output_tokens: 2048,
    });
    failUpstream = true;
    const rejected = await post("/api/chat", body, headers);
    assert.equal(rejected.status, 502);
    assert.equal(rejected.headers.get("www-authenticate"), null);
    assert.deepEqual(await rejected.json(), { error: "gateway" });
    assert.equal((await post("/api/logout", {}, headers)).status, 200);
    assert.equal((await post("/api/chat", body, headers)).status, 401);
    assert.equal((await post("/v1/responses", body, headers)).status, 405);
    assert.equal(requests.length, 2);

    failUpstream = false;
    const restored = await authorize("creator");
    assert.notEqual(restored.headers.Cookie, headers.Cookie);
    assert.deepEqual(await (await history(restored.headers)).json(), {
      turns: [completed.turn],
      before: null,
    });
    const memberHistory = await history((await authorize("member")).headers);
    assert.equal(memberHistory.status, 403);
    const other = (await authorize("other-creator")).headers;
    assert.deepEqual(await (await history(other, "?before=999")).json(), {
      turns: [],
      before: null,
    });
    const followUp = await post("/api/chat", { message: "پیام دوم" }, restored.headers);
    assert.equal(followUp.status, 200);
    assert.equal(requests[2].body.input, "پیام دوم");
    assert.equal(requests[2].body.user, requests[0].body.user);
    const stored = await (await history(restored.headers)).json();
    assert.deepEqual(
      stored.turns.map(({ message }) => message),
      ["سلام", "پیام دوم"],
    );
    assert.deepEqual(
      (await (await history(restored.headers, "?before=" + stored.turns[1].id)).json()).turns,
      [completed.turn],
    );

    const check = (overrides = {}) =>
      promisify(execFile)(
        process.execPath,
        [new URL("../manage.mjs", import.meta.url).pathname, "check-gateway"],
        { env: { ...env, JARVIS_STATE: "", ...overrides } },
      );
    const diagnostic = await check();
    assert.deepEqual(JSON.parse(diagnostic.stdout), { status: "ready_for_live_review" });
    assert.deepEqual(
      requests.slice(3).map(({ headers, body }) => [headers.authorization, body]),
      [
        [undefined, {}],
        ["Bearer " + token, {}],
      ],
    );
    denyAnonymous = false;
    await assert.rejects(check(), (err) => {
      assert.equal(err.code, 1);
      assert.deepEqual(JSON.parse(err.stdout), { status: "unexpected_anonymous_status" });
      assert.ok(!err.stdout.includes(token));
      return true;
    });
    assert.equal(requests.length, 6);
    assert.equal(requests[5].headers.authorization, undefined);

    denyAnonymous = true;
    const invalidTokenFile = join(dir, "invalid-gateway-token");
    await writeFile(invalidTokenFile, randomBytes(32).toString("hex"), { mode: 0o600 });
    await assert.rejects(check({ JARVIS_GATEWAY_TOKEN_FILE: invalidTokenFile }), (err) => {
      assert.equal(err.code, 1);
      assert.deepEqual(JSON.parse(err.stdout), { status: "credential_rejected" });
      assert.ok(!err.stdout.includes(token));
      return true;
    });
    assert.deepEqual(
      requests.slice(6).map((item) => item.body),
      [{}, {}],
    );
    const owner = restored.headers;
    const read = (path, headers) => fetch(origin + path, { headers });
    const project = async (headers, name) => {
      const response = await post(
        "/api/actions",
        { action: "project.create", input: { name } },
        headers,
      );
      assert.equal(response.status, 200);
      return (await response.json()).project.id;
    };
    const add = async (text, projectId, headers = owner) => {
      const response = await post("/api/memory", { operation: "add", text, projectId }, headers);
      assert.equal(response.status, 200);
      const { id, updated } = (await response.json()).notes.find((note) => note.text === text);
      return { id, updated, projectId };
    };
    const ownProject = await project(owner, "پروژهٔ سازنده");
    const otherProject = await project(other, "پروژهٔ دیگر");
    const personal = await add("یادداشت شخصی", null);
    const scoped = await add("یادداشت پروژه", ownProject);
    const otherRef = await add("حافظهٔ حساب دیگر", otherProject, other);

    assert.equal((await read("/api/memory?project=" + ownProject, other)).status, 404);
    assert.deepEqual(
      (await (await read("/api/memory", owner)).json()).notes.map(({ id }) => id),
      [personal.id],
    );
    assert.equal(
      (await post("/api/memory", { operation: "delete", id: scoped.id }, owner)).status,
      404,
    );
    const aged = await post("/api/memory", { operation: "add", text: "راهنمای بایگانی قدیمی",
      contextAllowed: true }, owner);
    const oldNote = (await aged.json()).notes.find(({ text }) => text === "راهنمای بایگانی قدیمی");
    const agingStore = openStore(dir);
    try {
      agingStore.prepare("UPDATE personal_notes SET updated=? WHERE id=?")
        .run(Date.now() - 31 * 86_400_000, oldNote.id);
    } finally { agingStore.close(); }
    const previewAged = () => post("/api/memory/context",
      { message: "بایگانی قدیمی", projectId: null, includeHistory: false }, owner);
    assert.equal((await (await previewAged()).json()).context[0].id, oldNote.id);
    assert.equal((await post("/api/memory", { operation: "context-window", days: 30, owner: 1 }, other)).status, 400);
    assert.equal((await post("/api/memory", { operation: "context-window", days: 30 }, owner)).status, 200);
    assert.deepEqual((await (await previewAged()).json()).context, []);
    assert.equal((await (await read("/api/memory?policy=1", other)).json()).contextDays, null);
    assert.equal((await (await read("/api/memory?policy=1", owner)).json()).contextDays, 30);
    assert.ok((await (await read("/api/memory?export=1", owner)).json()).notes.some(({ id }) => id === oldNote.id));
    assert.equal((await post("/api/memory", { operation: "context-window", days: null }, owner)).status, 200);
    assert.equal((await (await previewAged()).json()).context[0].id, oldNote.id);

    const dispatchCount = requests.length;
    for (const ref of [
      otherRef,
      { ...scoped, projectId: null },
      { ...personal, projectId: ownProject },
      { ...scoped, text: "forged" },
    ]) {
      assert.equal((await post("/api/chat", { message: "سلام", memory: ref }, owner)).status, 404);
    }
    assert.equal(requests.length, dispatchCount);
    const marker = "برای یادداشت بنویس";
    for (const [ref, note] of [
      [personal, "یادداشت شخصی"],
      [scoped, "یادداشت پروژه"],
    ]) {
      const response = await post("/api/chat", { message: marker, memory: ref }, owner);
      assert.equal(response.status, 200);
      const { turn } = await response.json();
      assert.equal(turn.message, marker);
      assert.ok(!JSON.stringify(turn).includes(note));
      const sent = requests.at(-1).body;
      assert.match(sent.user, /^shadverse-memory:[a-f0-9-]+$/);
      assert.deepEqual(JSON.parse(sent.input.split("\n")[1]), {
        request: marker,
        selectedNote: note,
      });
    }
    assert.notEqual(requests.at(-1).body.user, requests.at(-2).body.user);
    const edit = await post(
      "/api/memory",
      { operation: "edit", projectId: ownProject, id: scoped.id, text: "ویرایش" },
      owner,
    );
    assert.equal(edit.status, 200);
    assert.equal((await post("/api/chat", { message: marker, memory: scoped }, owner)).status, 404);
    assert.equal((await post("/api/chat", { message: "بدون حافظه" }, owner)).status, 200);
    assert.equal(requests.at(-1).body.input, "بدون حافظه");
    assert.equal(requests.at(-1).body.user, requests[0].body.user);
    assert.ok(!(await (await history(owner)).text()).includes("یادداشت پروژه"));
    const eligibility = { kind: "preference", contextAllowed: true };
    const save = (text, projectId, options, headers = owner) =>
      post(
        "/api/memory",
        {
          operation: "add",
          text,
          projectId,
          ...options,
        },
        headers,
      );
    const approvedNote = "تقویم پروژه: ترجیح رنگ آبی";
    assert.equal((await save(approvedNote, ownProject, eligibility)).status, 200);
    assert.equal((await save("تقويم پروژه: ترجیح رنگ آبي", ownProject, eligibility)).status, 409);
    assert.equal((await save("تقویم پروژه: عبارت خصوصی", ownProject)).status, 200);
    assert.equal(
      (await save("تقویم پروژه: حساب دیگر", otherProject, eligibility, other)).status,
      200,
    );
    assert.equal(
      (
        await post(
          "/api/chat",
          { message: "تقویم پروژه را بازبینی کن", projectId: ownProject },
          owner,
        )
      ).status,
      200,
    );
    const projectScope = { projectId: ownProject, includeHistory: true };
    const question = "تقويم پروژه چیست؟";
    const preview = (scope, headers = owner) =>
      post(
        "/api/memory/context",
        {
          message: question,
          ...scope,
        },
        headers,
      );
    const beforePreview = requests.length;
    assert.equal((await preview(projectScope, other)).status, 403);
    assert.equal((await preview({ ...projectScope, projectId: otherProject })).status, 400);
    const personalPreview = await preview({ projectId: null, includeHistory: true });
    assert.deepEqual((await personalPreview.json()).context, []);
    const { context } = await (await preview(projectScope)).json();
    assert.deepEqual(context.map(({ kind, text }) => [kind, text]).sort(), [
      ["conversation", "تقویم پروژه را بازبینی کن"],
      ["preference", approvedNote],
    ]);
    assert.equal(requests.length, beforePreview, "preview stays local");
    const refs = context.map(({ id, updated, kind }) => [id, updated, kind]);
    assert.equal(
      (
        await post(
          "/api/chat",
          {
            message: question,
            memoryContext: { ...projectScope, refs: [[999, 999, "conversation"]] },
          },
          owner,
        )
      ).status,
      409,
    );
    assert.equal(requests.length, beforePreview);
    assert.equal(
      (
        await post(
          "/api/chat",
          {
            message: question,
            memoryContext: { ...projectScope, refs },
          },
          owner,
        )
      ).status,
      200,
    );
    const sent = requests.at(-1).body;
    assert.match(sent.user, /^shadverse-memory:/u);
    assert.deepEqual(
      JSON.parse(sent.input.split("\n")[1]).context,
      context.map(({ kind, text }) => ({ kind, text })),
    );
    const privateAgain = await post(
      "/api/memory",
      {
        operation: "edit",
        id: context.find(({ kind }) => kind === "preference").id,
        projectId: ownProject,
        text: approvedNote,
        contextAllowed: false,
      },
      owner,
    );
    assert.equal(privateAgain.status, 200);
    assert.equal(
      (
        await post(
          "/api/chat",
          {
            message: question,
            memoryContext: { ...projectScope, refs },
          },
          owner,
        )
      ).status,
      409,
    );
    const realm = "/api/creator/bootstrap";
    assert.equal((await read(realm, other)).status, 403);
    assert.equal((await read(realm + "?export=1", {})).status, 401);
    assert.equal((await read(realm, (await authorize("member")).headers)).status, 403);
    const initial = await (await read(realm, owner)).json();
    assert.equal(initial.revision, 0);
    assert.deepEqual(initial.package.sections.organization, []);
    const organizationText = "راهبرد سازمانی تنها با دادهٔ آزمایشی بررسی می‌شود";
    const projectText = "بودجه آزمایشی در این پروژه صفر است";
    const pack = {
      schemaVersion: 1,
      sections: {
        organization: [{ id: "mission", title: "راهبرد سازمانی", text: organizationText }],
        projects: [
          {
            id: "sample",
            title: "پروژه نمونه",
            text: "فقط راهنمای آزمایشی",
            workspaceProjectId: ownProject,
          },
        ],
        skills: [{ id: "review", title: "سرواژهٔ یکتا", projectId: "sample", text: "نمونهٔ روش بازبینی" }],
        milestones: [
          { id: "budget", title: "بودجه آزمایشی", projectId: "sample", text: projectText },
        ],
      },
    };
    assert.equal((await post(realm, { revision: 0, package: pack }, other)).status, 403);
    assert.equal(
      (await post(realm, { revision: 0, package: { ...pack, schemaVersion: 99 } }, owner)).status,
      400,
    );
    assert.equal(
      (
        await post(
          realm,
          {
            revision: 0,
            package: {
              ...pack,
              sections: {
                projects: [{ ...pack.sections.projects[0], workspaceProjectId: otherProject }],
              },
            },
          },
          owner,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await post(
          realm,
          {
            revision: 0,
            package: {
              ...pack,
              sections: {
                organization: [{ id: "no", title: "Private", text: token }],
              },
            },
          },
          owner,
        )
      ).status,
      400,
    );
    const saved = await post(realm, { revision: 0, package: pack }, owner);
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).revision, 1);
    assert.equal((await post(realm, { revision: 0, package: pack }, owner)).status, 409);
    const exported = await read(realm + "?export=1", owner);
    assert.match(exported.headers.get("content-disposition"), /creator-bootstrap\.json/u);
    assert.deepEqual((await exported.json()).sections.milestones, pack.sections.milestones);
    const findOrg = (message, projectId, includeBootstrap) =>
      post(
        "/api/memory/context",
        {
          message,
          projectId,
          includeBootstrap,
          includeHistory: false,
        },
        owner,
      );
    const beforeBootstrap = requests.length;
    assert.deepEqual((await (await findOrg("راهبرد سازمانی", null, false)).json()).context, []);
    assert.deepEqual((await (await findOrg("بودجه آزمایشی", null, true)).json()).context, []);
    const scopedBootstrap = (await (await findOrg("بودجه آزمایشی", ownProject, true)).json())
      .context;
    assert.equal(scopedBootstrap.length, 1);
    assert.ok(scopedBootstrap[0].text.includes(projectText));
    const approvedOrganization = (await (await findOrg("راهبرد سازمانی", null, true)).json())
      .context;
    assert.equal(approvedOrganization.length, 1);
    assert.equal(approvedOrganization[0].kind, "organization");
    assert.equal(requests.length, beforeBootstrap);
    const approvedTurn = {
      message: "راهبرد سازمانی",
      memoryContext: {
        projectId: null,
        includeBootstrap: true,
        includeHistory: false,
        refs: approvedOrganization.map(({ id, updated, kind }) => [id, updated, kind]),
      },
    };
    assert.equal((await post("/api/chat", approvedTurn, owner)).status, 200);
    assert.match(requests.at(-1).body.input, /راهبرد سازمانی/u);
    assert.doesNotMatch(requests.at(-1).body.input, /بودجه آزمایشی/u);
    assert.equal((await post(realm, { revision: 1, package: pack }, owner)).status, 200);
    assert.equal((await post("/api/chat", approvedTurn, owner)).status, 409);
    const skillQuestion = "سرواژه یکتا";
    let skillState = await (await read(realm, owner)).json();
    const pin = skillState.skills[0];
    assert.equal(pin.permission, "context.read");
    assert.equal(pin.active, false);
    assert.deepEqual((await (await findOrg(skillQuestion, ownProject, true)).json()).context, []);
    const reviewSkill = (operation, revision, digest = pin.digest, who = owner) =>
      post(realm, { operation, revision, id: pin.id, digest }, who);
    assert.equal((await reviewSkill("skill_approve", skillState.revision, pin.digest, other)).status, 403);
    assert.equal((await reviewSkill("skill_approve", skillState.revision, "0".repeat(64))).status, 409);
    skillState = await (await reviewSkill("skill_approve", skillState.revision)).json();
    assert.ok(skillState.skills[0].active);
    assert.deepEqual((await (await findOrg(skillQuestion, null, true)).json()).context, []);
    const skillContext = (await (await findOrg(skillQuestion, ownProject, true)).json()).context;
    assert.deepEqual(skillContext.map(({ id }) => id), ["bootstrap:skills:review"]);
    const reviewedSkillTurn = {
      message: skillQuestion, projectId: ownProject, stream: true,
      memoryContext: {
        projectId: ownProject, includeBootstrap: true, includeHistory: false,
        refs: skillContext.map(({ id, updated, kind }) => [id, updated, kind]),
      },
    };
    const skillStream = await post("/api/chat", reviewedSkillTurn, owner);
    assert.equal(skillStream.status, 200);
    assert.match(await skillStream.text(), /event: result/u);
    assert.match(requests.at(-1).body.input, /نمونهٔ روش بازبینی/u);
    skillState = await (await reviewSkill("skill_disable", skillState.revision)).json();
    assert.equal(skillState.skills[0].active, false);
    assert.equal((await post("/api/chat", reviewedSkillTurn, owner)).status, 409);
    skillState = await (await reviewSkill("skill_approve", skillState.revision)).json();
    assert.equal((await post("/api/chat", reviewedSkillTurn, owner)).status, 409);
    const edited = structuredClone(pack);
    edited.sections.skills[0].text = "نسخهٔ تازه";
    skillState = await (await post(realm, { revision: skillState.revision, package: edited }, owner)).json();
    assert.equal(skillState.skills[0].active, false);
    assert.notEqual(skillState.skills[0].digest, pin.digest);
    skillState = await (await post(realm, { revision: skillState.revision, package: pack }, owner)).json();
    assert.equal(skillState.skills[0].active, false);
    const meeting = (await (await post("/api/meetings", {
      operation: "create", title: "جلسهٔ آزمایشی", project: ownProject, mode: "advisor",
      retention: 7, participants: 2,
    }, owner)).json()).meeting;
    const meetingWrite = (operation, fields = {}) =>
      post("/api/meetings", { operation, id: meeting.id, ...fields }, owner);
    await meetingWrite("start", { consent: true });
    const transcript = (await (await meetingWrite("append", {
      kind: "transcript", text: "اصل آزمایشی گفت‌وگو", elapsed: 500, speaker: 1, uncertain: true,
    })).json()).entries[0];
    const decision = (await (await meetingWrite("append", {
      kind: "decision", text: "پژواک اختصاصی", sources: [transcript.id],
    })).json()).entries.at(-1);
    const advisor = await post("/api/meeting-pipeline", {
      operation: "review", id: meeting.id, stage: "creator_advice", sources: [transcript.id],
      contextQuery: "بودجه آزمایشی",
    }, owner);
    assert.equal(advisor.status, 200);
    const privateReview = await advisor.json();
    assert.equal(privateReview.audience, "creator");
    assert.ok(privateReview.approvedContext[0].text.includes("بودجه آزمایشی"));
    assert.equal(privateReview.selected[0].uncertain, true);
    await meetingWrite("stop");
    assert.equal((await post("/api/meeting-pipeline", {
      operation: "request", approval: privateReview.approval,
    }, owner)).status, 409);
    const contextPreview = (projectId) => findOrg("پژواک اختصاصی", projectId, false);
    assert.deepEqual((await (await contextPreview(ownProject)).json()).context, []);
    assert.equal((await meetingWrite("knowledge_link", { entry: decision.id, linked: true })).status, 200);
    assert.deepEqual((await (await contextPreview(null)).json()).context, []);
    const linked = (await (await contextPreview(ownProject)).json()).context;
    assert.equal(linked[0].id, "meeting:" + decision.id);
    const meetingTurn = {
      message: "پژواک اختصاصی", projectId: ownProject,
      memoryContext: {
        projectId: ownProject, includeBootstrap: false, includeHistory: false,
        refs: linked.map(({ id, updated, kind }) => [id, updated, kind]),
      },
    };
    assert.equal((await post("/api/chat", meetingTurn, owner)).status, 200);
    assert.match(requests.at(-1).body.input, /پژواک اختصاصی/u);
    assert.equal((await meetingWrite("delete")).status, 200);
    assert.equal((await post("/api/chat", meetingTurn, owner)).status, 409);
    const streamed = await post("/api/chat", { message: "جریان پاسخ", stream: true }, owner);
    assert.match(streamed.headers.get("content-type"), /^text\/event-stream/u);
    assert.equal(streamed.headers.get("x-accel-buffering"), "no");
    const collected = await streamed.text();
    assert.match(collected, /event: delta\ndata: .*متن /u);
    assert.match(collected, /event: delta\ndata: .*پیوسته/u);
    const eventLine = collected.split("\n").find((line) => line.startsWith('data: {"reply"'));
    const result = JSON.parse(eventLine.slice(6));
    assert.equal(result.turn.reply, "متن پیوسته");
    assert.ok(
      result.latency.firstTextMs >= 0 && result.latency.totalMs >= result.latency.firstTextMs,
    );
    const rejectedStream = await post(
      "/api/chat",
      { message: "آزمون بخش‌بندی", stream: true },
      owner,
    );
    const visibleStream = await rejectedStream.text();
    assert.doesNotMatch(visibleStream, new RegExp(token.slice(0, 31), "u"));
    assert.ok(visibleStream.includes('event: error\ndata: {"error":"gateway"}'));
    const cancel = new AbortController();
    const interrupted = await fetch(origin + "/api/chat", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...owner },
      body: JSON.stringify({ message: "لغو جریان", stream: true }),
      signal: cancel.signal,
    });
    assert.match(interrupted.headers.get("content-type"), /^text\/event-stream/u);
    cancel.abort();
    for (let attempt = 0; attempt < 40 && !upstreamCanceled; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(upstreamCanceled, true);
    upstreamCanceled = false;
    const emergency = await post("/api/chat", { message: "لغو جریان", stream: true }, owner);
    assert.match(emergency.headers.get("content-type"), /^text\/event-stream/u);
    const gate = (operation) => post("/api/guardian", { operation, target: "inference" }, owner);
    assert.equal((await gate("pause")).status, 200);
    assert.match(await emergency.text(), /"error":"feature_paused"/u);
    const beforePausedChat = requests.length;
    const refused = await post("/api/chat", { message: "ارسال ممنوع" }, owner);
    assert.equal(refused.status, 503);
    assert.equal((await refused.json()).error, "feature_paused");
    assert.equal(requests.length, beforePausedChat);
    for (let attempt = 0; attempt < 40 && !upstreamCanceled; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(upstreamCanceled, true);
    assert.equal((await gate("resume")).status, 200);
    assert.equal((await post("/api/chat", { message: "بازگشت" }, owner)).status, 200);
    const createThread = (title, projectId) => post("/api/conversations", { operation: "create", title, projectId }, owner);
    assert.equal((await createThread("Unauthorized scope", otherProject)).status, 400);
    const { thread: firstThread } = await (await createThread("گفتگوی سفر", ownProject)).json();
    const { thread: secondThread } = await (await createThread("Personal thread", null)).json();
    const firstReply = await post("/api/chat", { message: "نشانهٔ سفر", threadId: firstThread.id }, owner);
    assert.equal(firstReply.status, 200);
    const upstreamKey = requests.at(-1).body.user;
    assert.match(upstreamKey, /:thread:/u);
    assert.equal((await post("/api/chat", { message: "نشانه را به خاطر بیاور", threadId: firstThread.id }, owner)).status, 200);
    assert.equal(requests.at(-1).body.user, upstreamKey);
    assert.equal((await post("/api/chat", { message: "Private tag", threadId: secondThread.id }, owner)).status, 200);
    assert.notEqual(requests.at(-1).body.user, upstreamKey);
    assert.equal((await post("/api/chat", { message: "Scope mix", projectId: null, threadId: firstThread.id }, owner)).status, 400);
    assert.doesNotMatch(await (await history(owner)).text(), /نشانهٔ سفر|Private tag/u);
    assert.match(await (await history(owner, "?thread=" + firstThread.id)).text(), /نشانهٔ سفر/u);
    const search = await post("/api/conversations", { operation: "search", query: "نشانهٔ سفر" }, owner);
    assert.deepEqual((await search.json()).threads.map(({ id }) => id), [firstThread.id]);
    assert.equal((await post("/api/conversations", { operation: "rename", id: firstThread.id, title: "سفر تازه" }, owner)).status, 200);
    assert.equal((await post("/api/conversations", { operation: "delete", id: secondThread.id }, owner)).status, 200);
    assert.equal((await history(owner, "?thread=" + secondThread.id)).status, 404);
    const importMemory = (projectId, notes) => post("/api/memory", { operation: "import", projectId, notes }, owner);
    const importNote = { text: "ترجیح خیلی ویژه برای واردکردن", kind: "preference", contextAllowed: true };
    assert.equal((await importMemory(otherProject, [importNote])).status, 404);
    assert.equal((await importMemory(ownProject, [importNote, importNote])).status, 409);
    const added = await importMemory(ownProject, [importNote]);
    assert.equal(added.status, 200);
    assert.equal((await added.json()).notes.find(({ text }) => text === importNote.text).contextAllowed, 0);
    const begin = requests.length;
    const modelProbe = await post("/api/models", { operation: "probe" }, owner);
    assert.equal((await modelProbe.json()).diagnostic, "ready_for_live_review");
    assert.equal(requests.slice(begin).length, 2);
    assert.ok(requests.slice(begin).every(({ body }) => !Object.hasOwn(body, "input")));
    const persistedHistory = await (await history(owner)).text();
    assert.match(persistedHistory, /متن پیوسته/u);
    assert.doesNotMatch(persistedHistory, /لغو جریان|آزمون بخش‌بندی/u);
  },
);
