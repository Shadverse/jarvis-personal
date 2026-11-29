import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { addUser, openStore } from "../auth.mjs";
import { localProcess } from "../local-process.mjs";
import { loadLocalMedia } from "../local-media.mjs";

const tessdata = process.env.JARVIS_LOCAL_TEST_TESSDATA;
const artifactDir = process.env.JARVIS_LOCAL_TEST_ARTIFACTS;

test("the private product creates real edited media and recognizes synthetic English and Persian sources", async (t) => {
  if (!await loadLocalMedia(true) || !tessdata) {
    if (process.env.JARVIS_LOCAL_TEST_REQUIRED === "1") assert.fail("Required local media or OCR fixtures are unavailable");
    return t.skip("Run with the reviewed FFmpeg build and JARVIS_LOCAL_TEST_TESSDATA");
  }
  const root = await mkdtemp(join(tmpdir(), "jarvis-creative-local-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = join(root, "state");
  await mkdir(state, { mode: 0o700 });
  const db = openStore(state);
  const password = randomUUID();
  await addUser(db, "creator", password, "creator");
  await addUser(db, "reviewer", password, "creator");
  db.close();

  execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=blue:s=160x120:r=20:d=2",
    "-c:v", "libx264", "-threads", "1", join(root, "clip.mp4")]);
  execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=green:s=160x120:r=20:d=2",
    "-c:v", "libx264", "-threads", "1", join(root, "clip2.mp4")]);
  execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    join(root, "tone.wav")]);
  execFileSync("python3", ["-I", "-B", "-c", `
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import sys
root=Path(sys.argv[1])
fa=Image.new("RGB",(1000,350),"white")
draw=ImageDraw.Draw(fa)
font=ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf",65)
draw.text((950,45),"گزارش آزمایشی",font=font,fill="black",anchor="ra",direction="rtl",language="fa")
fa.save(root/"persian.png")
en=Image.new("RGB",(1000,500),"white")
draw=ImageDraw.Draw(en)
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",60)
draw.text((80,120),"JARVIS SAMPLE INVOICE",font=font,fill="black")
draw.text((80,220),"TOTAL 125",font=font,fill="black")
en.save(root/"scan.pdf","PDF",resolution=150.0)
`, root]);

  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://localhost:" + port;
  const officePython = execFileSync("python3", ["-I", "-c",
    "import sys,docx,openpyxl; print(sys.executable)"], { encoding: "utf8" }).trim();
  const server = spawn(process.execPath, [new URL("../server.mjs", import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state, TMPDIR: root,
      JARVIS_MEDIA_LOCAL: "1", JARVIS_OCR_TESSDATA: tessdata, JARVIS_DOCUMENT_PYTHON: officePython },
  });
  const exit = once(server, "exit");
  t.after(async () => { server.kill(); await exit; });
  await Promise.race([once(server.stdout, "data"), exit.then(() => assert.fail("Local app exited"))]);
  const post = (path, body, headers = {}) => fetch(origin + "/api/" + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  const get = (path, headers) => fetch(origin + "/api/" + path, { headers });
  async function login(name) {
    const res = await post("login", { name, password });
    assert.equal(res.status, 200);
    return { Cookie: res.headers.get("set-cookie").split(";")[0], "X-CSRF-Token": (await res.json()).csrf };
  }
  const owner = await login("creator"), other = await login("reviewer");
  const wave = await readFile(join(root, "tone.wav"));
  let networkHits = 0;
  const localMediaServer = createHttpServer((_, response) => {
    networkHits++;
    response.writeHead(200, { "Content-Type": "audio/wav" });
    response.end(wave);
  }).listen(0, "127.0.0.1");
  await once(localMediaServer, "listening");
  try {
    const url = "http://127.0.0.1:" + localMediaServer.address().port;
    assert.equal(await localProcess("/usr/bin/ffmpeg", ["-nostdin", "-v", "error", "-i", url,
      "-f", "null", "-"]), null);
    assert.equal(networkHits, 0);
  } finally {
    await new Promise((resolve) => localMediaServer.close(resolve));
  }
  async function upload(name) {
    const res = await post("documents", { operation: "add", name, content: (await readFile(join(root, name))).toString("base64") }, owner);
    assert.equal(res.status, 200, name);
    return (await res.json()).files.find((item) => item.name === name).id;
  }
  const png = await upload("persian.png"), pdf = await upload("scan.pdf");
  const cancelSignal = new AbortController();
  const encoding = localProcess("/usr/bin/ffmpeg", ["-nostdin", "-v", "error", "-re", "-i", "clip.mp4",
    "-f", "null", "-"], { cwd: root, signal: cancelSignal.signal });
  await delay(120);
  cancelSignal.abort();
  assert.equal(await encoding, null, "the real worker must be canceled before it finishes");
  const clip = await upload("clip.mp4"), clip2 = await upload("clip2.mp4"), tone = await upload("tone.wav");
  const project = (await (await post("actions", {
    action: "project.create", input: { name: "Synthetic creative project" },
  }, owner)).json()).project.id;
  assert.equal((await post("documents", { operation: "move", id: clip2, projectId: project }, owner)).status, 200);
  const registry = (await (await get("studio", owner)).json()).registry;
  assert.ok(registry.localCaptions);
  assert.equal(registry.capabilities.find(({ id }) => id === "image.generate").state, "provider_disabled");
  async function save(name, bytes) {
    await writeFile(join(root, name), bytes);
    if (artifactDir) {
      await mkdir(artifactDir, { recursive: true });
      await writeFile(join(artifactDir, name), bytes, { mode: 0o600 });
    }
  }
  const durations = {};
  async function edit(name, input) {
    const job = { operation: "create", lang: "fa", requestId: randomUUID(), ...input };
    assert.equal((await post("studio", job, other)).status, 404);
    const then = performance.now();
    const queued = await post("studio", job, owner);
    const body = await queued.json();
    assert.equal(queued.status, 202, JSON.stringify(body));
    const id = body.jobs.find((item) => item.state === "queued").id;
    assert.equal((await post("studio", job, owner)).status, 200);
    assert.equal((await post("studio", { ...job, settings: { ...job.settings, invalid: true } }, owner)).status, 400);
    for (let i = 0; i < 120; i++) {
      const status = (await (await get("studio", owner)).json()).jobs.find((item) => item.id === id);
      if (status.state === "failed") assert.fail(name + " failed: " + status.error);
      if (status.state === "completed") break;
      await delay(50);
    }
    const result = await get("studio?artifact=" + id, owner);
    assert.equal(result.status, 200);
    assert.ok(result.headers.get("etag"));
    assert.equal((await get("studio?artifact=" + id, other)).status, 404);
    await save(name, Buffer.from(await result.arrayBuffer()));
    durations[name] = Math.round(performance.now() - then);
  }
  await edit("cropped-persian.webp", { capability: "image.edit", source: png, format: "webp", settings: { width: 320, height: 160, crop: true } });
  const video = { capability: "video.edit", source: clip, secondSource: clip2, format: "mp4",
    settings: { start: 0.25, duration: 1, compose: true, caption: "نمونه فارسی ۱۰۰٪", captionFrom: 0.2, captionUntil: 0.8 } };
  assert.equal((await post("studio", { operation: "create", lang: "fa", ...video }, owner)).status, 404);
  assert.equal((await post("documents", { operation: "move", id: clip, projectId: project }, owner)).status, 200);
  await edit("two-clips-persian.mp4", video);
  await edit("trimmed-audio.opus", { capability: "audio.edit", source: tone, format: "opus",
    settings: { start: 0.5, duration: 1, gain: 0.5 } });
  await edit("trimmed-audio.wav", { capability: "audio.edit", source: tone, format: "wav",
    settings: { start: 0.5, duration: 0.5, gain: 0.5 } });
  const probe = (name) => JSON.parse(execFileSync("/usr/bin/ffprobe", ["-v", "error", "-show_streams", "-show_format",
    "-of", "json", join(root, name)], { encoding: "utf8" }));
  assert.equal(probe("cropped-persian.webp").streams[0].width, 320);
  assert.equal(probe("cropped-persian.webp").streams[0].height, 160);
  const clipResult = probe("two-clips-persian.mp4");
  assert.equal(clipResult.streams[0].width, 640);
  assert.ok(Math.abs(Number(clipResult.format.duration) - 1) < 0.12);
  assert.ok(Math.abs(Number(probe("trimmed-audio.opus").format.duration) - 1) < 0.12);
  assert.equal(Number(probe("trimmed-audio.wav").format.duration), 0.5);
  const peak = (name) => {
    const pcm = execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-i", join(root, name), "-f", "s16le", "pipe:1"]);
    let max = 0;
    for (let i = 0; i + 1 < pcm.length; i += 2) max = Math.max(max, Math.abs(pcm.readInt16LE(i)));
    return max;
  };
  assert.ok(Math.abs(peak("trimmed-audio.wav") / peak("tone.wav") - 0.5) < 0.06);
  const captionPixels = (seconds) => {
    const sample = execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-ss", seconds, "-i", join(root, "two-clips-persian.mp4"),
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-threads", "1", "pipe:1"]);
    let white = 0;
    for (let i = 640 * 185 * 3; i + 2 < sample.length; i += 3)
      if (sample[i] >= 225 && sample[i + 1] >= 225 && sample[i + 2] >= 225) white++;
    return white;
  };
  assert.equal(captionPixels("0.05"), 0);
  assert.ok(captionPixels("0.45") > 45, "Persian caption produces visible light pixels during its cue");
  assert.equal(captionPixels("0.9"), 0);

  await writeFile(join(root, "synthetic.csv"), "نام,مبلغ\nنمونه,۱۲\nآزمایشی,۱۸\n", "utf8");
  const spreadsheet = await upload("synthetic.csv");
  for (const [name, format] of [["structured-report.docx", "docx"], ["structured-report.xlsx", "xlsx"]]) {
    const res = await get("documents?id=" + spreadsheet + "&report=" + format + "&lang=fa", owner);
    assert.equal(res.status, 200);
    await save(name, Buffer.from(await res.arrayBuffer()));
  }
  execFileSync(officePython, ["-I", "-B", "-c", `
import sys
from pathlib import Path
from docx import Document
from openpyxl import load_workbook
root=Path(sys.argv[1])
assert "synthetic.csv" in Document(root/"structured-report.docx").paragraphs[0].text
wb=load_workbook(root/"structured-report.xlsx", read_only=True)
assert any(any("مبلغ" in str(v) for v in row) for ws in wb for row in ws.values)
`, root]);

  async function ocr(id, language, query) {
    const body = { operation: "ocr", id, language, query };
    assert.equal((await post("documents", body, other)).status, 404);
    const then = performance.now();
    const res = await post("documents", body, owner);
    const extracted = await res.json();
    assert.equal(res.status, 200, JSON.stringify(extracted));
    assert.equal(extracted.sourceId, id);
    assert.ok(extracted.passages.every(({ confidence }) => Number.isInteger(confidence) && confidence >= 0 && confidence <= 100));
    durations["ocr-" + language] = Math.round(performance.now() - then);
    return extracted;
  }
  const english = await ocr(pdf, "eng", "invoice");
  assert.match(english.passages[0].text, /JARVIS SAMPLE INVOICE/u);
  assert.match(english.passages[0].label, /^Page 1/u);
  const persian = await ocr(png, "fas", "");
  const search = async (query, headers = owner) => {
    const response = await post("workspace/search", { query, projectId: null }, headers);
    assert.equal(response.status, 200);
    return (await response.json()).results;
  };
  assert.ok((await search("TOTAL 125")).some(({ id }) => id === pdf));
  assert.ok((await search("گزارش آزمايشي")).some(({ id }) => id === png));
  assert.deepEqual(await search("گزارش آزمايشي", other), []);
  assert.equal((await post("documents", { operation: "delete", id: pdf }, owner)).status, 200);
  assert.deepEqual(await search("TOTAL 125"), []);
  assert.match(persian.passages.map(({ text }) => text).join(" "), /گزارش آزمایشی/u);
  for (const [name, result] of [["ocr-english.json", english], ["ocr-persian.json", persian]]) {
    const { sourceId, ...publicFixture } = result;
    await save(name, JSON.stringify(publicFixture, null, 2) + "\n");
  }
  assert.equal((await post("memory", { operation: "add", text: "راهنمای گزارش آزمایشی پروژه", projectId: project,
    kind: "preference", contextAllowed: true }, owner)).status, 200);
  const started = performance.now();
  const preview = { message: "راهنمای گزارش آزمایشی", projectId: project, includeHistory: false };
  const skills = (operation, data) => post("personal-skills", { operation, ...data }, owner);
  const choices = await (await skills("discover", { query: "راهنمای گزارش" })).json();
  const { kind, id, revision } = choices.evidence[0];
  const skill = await (await skills("generate", { title: "راهنمای گزارش آزمایشی", recipe: "style",
    evidence: [{ kind, id, revision }] })).json();
  assert.equal((await (await post("memory/context", preview, owner)).json()).recommendations.length, 0);
  assert.equal((await skills("approve", { id: skill.skill.id, expected: 1 })).status, 200);
  const context = await (await post("memory/context", preview, owner)).json();
  assert.equal(context.context[0].id, id);
  assert.equal(context.recommendations[0].id, skill.skill.id);
  assert.equal(context.recommendations[0].version, 1);
  assert.equal((await post("memory/context", preview, other)).status, 400);
  assert.equal((await (await post("memory/context", { ...preview, projectId: null }, owner)).json()).recommendations.length, 0);
  assert.equal((await skills("tool-prepare", { id: skill.skill.id, expected: 1, projectId: project,
    tool: "evidence_count", spendMicros: 0 })).status, 403);
  assert.equal((await skills("revoke", { id: skill.skill.id, expected: 1 })).status, 200);
  assert.deepEqual((await (await post("memory/context", preview, owner)).json()).recommendations, []);
  durations["offline-context-checks"] = Math.round(performance.now() - started);
  if (artifactDir) {
    for (const name of ["persian.png", "scan.pdf", "synthetic.csv"])
      await writeFile(join(artifactDir, name), await readFile(join(root, name)), { mode: 0o600 });
  }
  assert.ok(!(await readdir(root)).some((name) => name.startsWith("jarvis-worker-")), "worker scratch was removed");
  t.diagnostic(JSON.stringify(durations));

  const requireUi = createRequire(new URL("../../../../ui/package.json", import.meta.url));
  const browser = await requireUi("playwright").chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await page.goto(origin + "/login");
    await page.locator('#auth [name="name"]').fill("creator");
    await page.locator('#auth [name="password"]').fill(password);
    await page.locator('#auth button[type="submit"]').click();
    await page.locator('nav [data-action="studio"]').click();
    await page.getByText("ویرایش ویدئو", { exact: true }).click();
    await page.locator('[data-media-edit="video.edit"] input[name="caption"]').fill("نمونه فارسی");
    await page.locator('nav [data-action="workspace"]').click();
    await page.locator('[data-action="tab-files"]').click();
    await page.locator('[data-action="document-view-' + png + '"]').click();
    await page.locator('#document-ocr [name="language"]').selectOption("fas");
    await page.locator('#document-ocr button[type="submit"]').click();
    await page.getByText("گزارش آزمایشی", { exact: true }).waitFor();
    assert.ok(await page.locator('[data-action="document-ocr-download"]').isVisible());
  } finally { await browser.close(); }
});
