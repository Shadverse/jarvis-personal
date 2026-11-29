import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { addUser, invite, openStore } from "../auth.mjs";

test("private UTF-8 document intake preserves bytes and denies cross-account access", async (t) => {
  const fixtureScript = fileURLToPath(new URL("./document-formats-fixture.py", import.meta.url));
  let python, fixtures;
  try {
    python = execFileSync("python3", ["-I", "-c", "import sys; print(sys.executable)"], {
      encoding: "utf8",
    }).trim();
    fixtures = JSON.parse(
      execFileSync(python, ["-I", "-B", fixtureScript, "fixtures"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  } catch {
    t.diagnostic("Optional office/PDF fixture dependencies are unavailable; testing UTF-8 only.");
  }
  const dir = await mkdtemp(join(tmpdir(), "jarvis-documents-"));
  const db = openStore(dir);
  const password = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "member", password, "member", invite(db));
  await addUser(db, "othercreator", password, "creator");
  db.close();
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + port;
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: {
      ...process.env,
      PORT: String(port),
      JARVIS_ORIGIN: origin,
      JARVIS_STATE: dir,
      JARVIS_DOCUMENT_PYTHON: fixtures ? python : "",
    },
  });
  const exit = once(server, "exit");
  t.after(async () => {
    server.kill();
    await exit;
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(server.stdout, "data"),
    exit.then(() => assert.fail("App failed to start")),
  ]);
  const post = (path, body, headers = {}) =>
    fetch(origin + path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  async function signIn(name) {
    const response = await post("/api/login", { name, password });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.userId, undefined);
    return { Cookie: response.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": data.csrf };
  }
  const get = (headers, suffix = "") => fetch(origin + "/api/documents" + suffix, { headers });
  assert.equal((await get({})).status, 401);
  const creator = await signIn("creator");
  const member = await signIn("member");
  const otherCreator = await signIn("othercreator");
  const studio = (headers, id) => fetch(origin + "/api/studio" + (id ? "?artifact=" + id : ""), { headers });
  assert.equal((await studio(member)).status, 403);
  const registry = (await (await studio(creator)).json()).registry;
  assert.equal(registry.version, 1);
  for (const capability of ["image.generate", "video.generate", "audio.generate", "music.generate"])
    assert.equal((await post("/api/studio", { operation: "create", capability }, creator)).status, 503);
  const exact = Buffer.from("نام،مقدار\r\nنمونه،۳\r\n", "utf8");
  const upload = { operation: "add", name: "داده.csv", content: exact.toString("base64") };
  assert.equal((await post("/api/documents", upload, { Cookie: member.Cookie })).status, 403);
  assert.equal(
    (await post("/api/documents", { ...upload, name: "../escape.txt" }, member)).status,
    400,
  );
  assert.equal((await post("/api/documents", { ...upload, content: "/w==" }, member)).status, 400);
  const saved = await post("/api/documents", upload, member);
  assert.equal(saved.status, 200);
  const [document] = (await saved.json()).files;
  assert.equal(document.name, "داده.csv");
  assert.equal(document.bytes, exact.length);
  assert.equal(document.payload, undefined);
  const makeProject = async (name, headers) => (await (await post("/api/actions", {
    action: "project.create", input: { name },
  }, headers)).json()).project.id;
  const documentProject = await makeProject("پروژهٔ فایل", member);
  const foreignProject = await makeProject("پروژهٔ بیگانه", otherCreator);
  const move = (projectId, headers = member) => post("/api/documents", {
    operation: "move", id: document.id, projectId,
  }, headers);
  assert.equal((await move(foreignProject)).status, 404);
  assert.equal((await move(foreignProject, otherCreator)).status, 404);
  assert.equal((await move(documentProject)).status, 200);
  assert.deepEqual((await (await get(member, "?scope=personal")).json()).files, []);
  assert.equal((await (await get(member, "?project=" + documentProject)).json()).files[0].id, document.id);
  assert.equal((await get(otherCreator, "?project=" + documentProject)).status, 404);
  const search = (query, projectId, headers = member) =>
    post("/api/workspace/search", { query, projectId }, headers);
  const hits = (await (await search("داده", documentProject)).json()).results;
  assert.deepEqual(hits.map(({ kind, id }) => [kind, id]), [["file", document.id]]);
  assert.equal((await search("داده", documentProject, otherCreator)).status, 404);
  assert.deepEqual((await (await search("داده", null, otherCreator)).json()).results, []);
  assert.equal((await search("داده", documentProject, { Cookie: member.Cookie })).status, 403);
  assert.equal((await move(null)).status, 200);
  assert.deepEqual((await (await get(creator)).json()).files, []);
  assert.equal((await get(creator, "?id=" + document.id)).status, 404);
  assert.equal((await get(creator, "?preview=1&id=" + document.id)).status, 404);
  assert.equal(
    (await post("/api/documents", { operation: "delete", id: document.id }, creator)).status,
    404,
  );
  const preview = await get(member, "?preview=1&id=" + document.id);
  assert.deepEqual(await preview.json(), { name: "داده.csv", text: exact.toString("utf8") });
  const downloaded = await get(member, "?id=" + document.id);
  assert.equal(downloaded.headers.get("content-type"), "application/octet-stream");
  assert.match(downloaded.headers.get("content-disposition"), /^attachment;/);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), exact);
  assert.equal(
    (
      await post(
        "/api/documents",
        { ...upload, content: Buffer.alloc(1048577, 0x61).toString("base64") },
        member,
      )
    ).status,
    400,
  );
  assert.deepEqual(
    await (await post("/api/documents", { operation: "delete", id: document.id }, member)).json(),
    { files: [] },
  );
  const uploadBytes = async (name, content) => {
    const response = await post("/api/documents", { operation: "add", name, content }, member);
    assert.equal(response.status, 200, response.status === 200 ? name : await response.text());
    return (await response.json()).files.find((item) => item.name === name).id;
  };
  const csv = await uploadBytes(
    "آزمون.csv",
    Buffer.from("نام,مبلغ\nاوریون,۱۲\n=1+2,18").toString("base64"),
  );
  const analyze = (ids, question, headers = member) =>
    post(
      "/api/documents",
      {
        operation: "analyze",
        ids,
        question,
      },
      headers,
    );
  const data = await analyze([csv], "اوریون");
  const [summary] = (await data.json()).result;
  assert.equal(summary.passages[0].label, "CSV · 2");
  assert.deepEqual(summary.tables[0].columns, [
    { label: "مبلغ", count: 2, total: 30, min: 12, max: 18 },
  ]);
  assert.equal((await analyze([csv], "اوریون", creator)).status, 404);
  const localized = await uploadBytes("ارقام.csv",
    Buffer.from('مبلغ\n۱٬۲۳۴٫۵\n−۲۳۴٫۵\n"1,000"\n۱٬۲۳\n"2,5"').toString("base64"));
  const localizedReport = (await (await analyze([localized], "")).json()).result[0];
  assert.deepEqual(localizedReport.tables[0].columns, [
    { label: "مبلغ", count: 3, total: 2000, min: -234.5, max: 1234.5 },
  ]);
  if (fixtures) {
    const ids = {};
    for (const format of ["pdf", "docx", "xlsx", "pptx", "png"])
      ids[format] = await uploadBytes("sample." + format, fixtures[format]);
    for (const [format, question, expected] of [
      ["pdf", "Orion", "Orion invoice 2048"],
      ["docx", "اوریون", "شیوهٔ آزمون"],
      ["pptx", "اوریون", "اسلاید اوریون"],
    ]) {
      const response = await analyze([ids[format]], question);
      assert.equal(response.status, 200);
      assert.ok((await response.json()).result[0].passages[0].text.includes(expected));
    }
    const compared = await analyze([csv, ids.xlsx], "اوریون");
    assert.deepEqual(
      (await compared.json()).result.map((source) => source.tables[0].columns[0].total),
      [30, 30],
    );
    const photo = await get(member, "?preview=1&id=" + ids.png);
    assert.deepEqual((await photo.json()).image, { width: 13, height: 7 });
    assert.equal(
      (
        await post(
          "/api/documents",
          { operation: "add", name: "blocked.docx", content: fixtures.bad },
          member,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await post(
          "/api/documents",
          { operation: "add", name: "spoof.png", content: fixtures.pdf },
          member,
        )
      ).status,
      400,
    );
    assert.equal((await get(creator, "?report=pdf&id=" + csv)).status, 404);
    const artifacts = {};
    for (const format of ["pdf", "docx", "xlsx", "pptx"]) {
      const response = await get(member, "?report=" + format + "&id=" + csv);
      assert.equal(response.status, 200, format);
      assert.match(
        response.headers.get("content-disposition"),
        new RegExp("jarvis-report\\." + format),
      );
      artifacts[format] = Buffer.from(await response.arrayBuffer()).toString("base64");
    }
    const owned = await post("/api/documents", {
      operation: "add", name: "آزمون استودیو.csv",
      content: Buffer.from("نام,مبلغ\nاوریون,۱۲\n=1+2,18").toString("base64"),
    }, creator);
    const source = (await owned.json()).files[0].id;
    const jobInput = { operation: "create", capability: "document.report", source, format: "docx", lang: "fa" };
    assert.equal((await post("/api/studio", { ...jobInput, source: csv }, creator)).status, 404);
    assert.equal((await post("/api/studio", jobInput, { Cookie: creator.Cookie })).status, 403);
    const queued = await post("/api/studio", jobInput, creator);
    assert.equal(queued.status, 202);
    const initial = await queued.json();
    const { id, sourceName } = initial.jobs[0];
    assert.equal(sourceName, "آزمون استودیو.csv");
    assert.equal(initial.jobs[0].sourceId, undefined);
    assert.equal(initial.quota.used, 1);
    assert.equal(initial.quota.chargedMicros, 0);
    let status;
    for (let poll = 0; poll < 80; poll++) {
      status = (await (await studio(creator)).json()).jobs[0].state;
      if (status === "completed" || status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.equal(status, "completed");
    assert.deepEqual((await (await studio(otherCreator)).json()).jobs, []);
    assert.equal((await studio(otherCreator, id)).status, 404);
    const result = await studio(creator, id);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("content-disposition"), /jarvis-studio\.docx/u);
    const generated = Buffer.from(await result.arrayBuffer());
    assert.equal(result.headers.get("etag"), '"' + createHash("sha256").update(generated).digest("hex") + '"');
    artifacts.docx = generated.toString("base64");
    const project = (await (await post("/api/actions", {
      action: "project.create", input: { name: "پروژهٔ آزمایشی جلسه" },
    }, creator)).json()).project.id;
    const meetingPost = (body, headers = creator) => post("/api/meetings", body, headers);
    const otherGet = (suffix, headers = creator) => fetch(origin + "/api/meetings" + suffix, { headers });
    const request = { operation: "create", title: "جلسهٔ آزمایشی", project, mode: "moderator", retention: 7, participants: 2 };
    assert.equal((await meetingPost(request, member)).status, 403);
    assert.equal((await meetingPost(request, otherCreator)).status, 404);
    const created = (await (await meetingPost(request)).json()).meeting;
    const idQuery = "?id=" + created.id;
    const note = (kind, text, extra = {}) => meetingPost({ operation: "append", id: created.id, kind, text, ...extra });
    const transition = (operation, extra = {}) => meetingPost({ operation, id: created.id, ...extra });
    assert.equal((await note("summary", "خلاصهٔ دستی")).status, 409);
    assert.equal((await otherGet(idQuery, otherCreator)).status, 404);
    assert.equal((await transition("start", { consent: false })).status, 400);
    assert.equal((await transition("start", { consent: true })).status, 200);
    const firstSegment = (await (await note("transcript", "گفتهٔ آزمایشی", { elapsed: 300, speaker: 1, uncertain: true })).json()).entries[0];
    assert.equal(firstSegment.seq, 1);
    assert.equal((await note("decision", "منبع نامعتبر", { sources: [randomUUID()] })).status, 400);
    assert.equal((await transition("pause")).status, 200);
    assert.equal((await note("summary", "خلاصهٔ دستی")).status, 409);
    assert.equal((await transition("resume")).status, 200);
    assert.equal((await note("transcript", "زمان نامعتبر", { elapsed: 100, speaker: 2, uncertain: true })).status, 400);
    const decision = (await (await note("decision", "مصوبهٔ آزمایشی", { sources: [firstSegment.id] })).json()).entries.at(-1);
    assert.deepEqual(decision.sources, [firstSegment.id]);
    const query = "?q=" + encodeURIComponent("مصوبهٔ آزمایشی") + "&project=" + project;
    assert.equal((await (await otherGet(query)).json()).meetings[0].id, created.id);
    assert.equal((await otherGet(query, otherCreator)).status, 404);
    const item = (await (await note("action", "ساخت فایل آزمایشی", { assigned: "عضو نمونه", due: "2027-01-05" })).json()).entries.at(-1);
    assert.equal((await transition("approve_task", { entry: item.id })).status, 409);
    assert.equal((await transition("stop")).status, 200);
    const approval = await Promise.all([transition("approve_task", { entry: item.id }), transition("approve_task", { entry: item.id })]);
    assert.deepEqual(approval.map(({ status }) => status).sort(), [200, 409]);
    const due = Date.now() + 86_400_000;
    assert.equal((await transition("approve_reminder", { entry: item.id, due })).status, 200);
    const tasks = await fetch(origin + "/api/actions?project=" + project, { headers: creator });
    assert.deepEqual((await tasks.json()).tasks.map(({ title, due }) => [title, due]), [["ساخت فایل آزمایشی", due]]);
    assert.equal((await transition("knowledge_link", { entry: decision.id, linked: true })).status, 200);
    const pipeline = (body, headers = creator) => post("/api/meeting-pipeline", body, headers);
    const image = await post("/api/documents", { operation: "add", name: "visual.png", content: fixtures.png }, creator);
    assert.equal(image.status, 200);
    const ownImage = (await image.json()).files.find(({ name }) => name === "visual.png").id;
    const vision = { operation: "review", id: created.id, stage: "vision", sources: [ownImage] };
    assert.equal((await pipeline({ ...vision, sources: [ids.png] })).status, 404);
    const visual = await (await pipeline(vision)).json();
    assert.deepEqual(Object.keys(visual.selected[0]).sort(), ["id", "kind", "revision", "title"]);
    assert.equal((await pipeline({ operation: "request", approval: visual.approval })).status, 503);
    const reviewInput = { operation: "review", id: created.id, stage: "summary", sources: [firstSegment.id] };
    assert.equal((await pipeline(reviewInput, otherCreator)).status, 404);
    assert.equal((await pipeline({ ...reviewInput, stage: "creator_advice" })).status, 404);
    const reviewed = (await (await pipeline(reviewInput)).json());
    assert.equal(reviewed.selected[0].text, "گفتهٔ آزمایشی");
    const accepted = { operation: "request", approval: reviewed.approval };
    assert.equal((await pipeline(accepted, otherCreator)).status, 404);
    const outcome = await pipeline(accepted);
    assert.equal(outcome.status, 503);
    assert.equal((await outcome.json()).state, "blocked_provider");
    assert.equal((await pipeline(accepted)).status, 404);
    const cancel = (await (await pipeline(reviewInput)).json()).approval;
    assert.equal((await (await pipeline({ operation: "cancel", approval: cancel })).json()).state, "canceled");
    const stale = (await (await pipeline({ ...reviewInput, stage: "decisions" })).json()).approval;
    const correction = { entry: firstSegment.id, revision: firstSegment.revision,
      text: "گفتهٔ اصلاح‌شده", speaker: 1, uncertain: true };
    assert.equal((await meetingPost({ operation: "correct_transcript", id: created.id, ...correction }, otherCreator)).status, 404);
    assert.equal((await transition("correct_transcript", { ...correction, speaker: 31 })).status, 400);
    const corrected = await (await transition("correct_transcript", correction)).json();
    assert.equal(corrected.entries[0].elapsed, firstSegment.elapsed);
    assert.equal(corrected.entries[0].text, correction.text);
    assert.equal(corrected.entries[0].revision, firstSegment.revision + 1);
    assert.equal((await transition("correct_transcript", correction)).status, 409);
    assert.equal((await pipeline({ operation: "request", approval: stale })).status, 409);
    const sourceChanged = corrected.entries.find(({ id }) => id === decision.id);
    assert.equal(sourceChanged.stale, 1);
    assert.equal(sourceChanged.linked, null);
    assert.equal((await transition("knowledge_link", { entry: decision.id, linked: true })).status, 404);
    assert.equal((await transition("review_sources", { entry: decision.id, revision: decision.revision })).status, 409);
    assert.equal((await transition("review_sources", { entry: decision.id, revision: sourceChanged.revision })).status, 200);
    assert.equal((await transition("knowledge_link", { entry: decision.id, linked: true })).status, 200);
    const deletedReview = (await (await pipeline(reviewInput)).json()).approval;
    const exported = await otherGet(idQuery + "&export=json");
    const notes = await exported.json();
    assert.equal(notes.provenance, "manual");
    assert.equal(notes.entries[0].uncertain, 1);
    assert.equal(notes.entries[0].elapsed, 300);
    assert.equal(notes.entries.at(-1).assigned, "عضو نمونه");
    const plainMinutes = await otherGet(idQuery + "&export=txt");
    assert.match(plainMinutes.headers.get("content-type"), /^text\/plain; charset=utf-8$/iu);
    assert.match(plainMinutes.headers.get("content-disposition"), /jarvis-minutes\.txt/u);
    const minutesText = await plainMinutes.text();
    assert.match(minutesText, /صورت‌جلسه با ورود دستی/u);
    assert.match(minutesText, /مصوبهٔ آزمایشی.*#1 @ 0\.3s/u);
    assert.doesNotMatch(minutesText, /گفتهٔ اصلاح‌شده/u);
    const minutes = await otherGet(idQuery + "&export=docx");
    assert.equal(minutes.status, 200);
    execFileSync(python, ["-I", "-B", "-c", `import io,sys
from docx import Document
doc=Document(io.BytesIO(sys.stdin.buffer.read()))
assert "جلسهٔ آزمایشی" in doc.paragraphs[0].text
assert "w:bidi" in doc.paragraphs[0]._p.xml
assert any("مصوبهٔ آزمایشی" in p.text and "#1 @ 0.3s" in p.text for p in doc.paragraphs)
assert any("ساخت فایل آزمایشی" in p.text for p in doc.paragraphs)
`], { input: Buffer.from(await minutes.arrayBuffer()) });
    assert.equal((await transition("delete")).status, 200);
    assert.equal((await otherGet(idQuery + "&export=json")).status, 404);
    assert.equal((await pipeline({ operation: "request", approval: deletedReview })).status, 409);
    const surviving = await fetch(origin + "/api/actions?project=" + project, { headers: creator });
    assert.equal((await surviving.json()).tasks.length, 1);
    execFileSync(python, ["-I", "-B", fixtureScript, "verify"], {
      input: JSON.stringify(artifacts),
    });
  }
});
