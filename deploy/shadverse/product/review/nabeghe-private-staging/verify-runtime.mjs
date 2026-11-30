import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [runtime, expected] = process.argv.slice(2);
const scratch = await mkdtemp(join(tmpdir(), "jarvis-archive-review-"));
const state = join(scratch, "state");
await mkdir(state, { mode: 0o700 });
const reserve = createServer().listen(0, "127.0.0.1");
await once(reserve, "listening");
const port = reserve.address().port;
await new Promise((done) => reserve.close(done));
const origin = "http://localhost:" + port;
const app = spawn(process.execPath, [join(runtime, "server.mjs")], {
  env: { PATH: process.env.PATH, PORT: String(port), JARVIS_ORIGIN: origin, JARVIS_STATE: state },
});
const exit = once(app, "exit");
try {
  await Promise.race([once(app.stdout, "data"), exit.then(() => assert.fail("Archived product did not start"))]);
  const guide = await (await fetch(origin + "/api/guide")).json();
  assert.equal(guide.sourceCommit, expected);
  for (const path of ["/api/session", "/api/business", "/api/admin/reports", "/api/models", "/api/chat"])
    assert.equal((await fetch(origin + path)).status, 401);
  assert.equal((await fetch(origin + "/v1/responses")).status, 404);
  const release = (...args) => JSON.parse(execFileSync(process.execPath, [join(runtime, "release.mjs"), ...args], {encoding:"utf8"}));
  const baseline = release("health", state);
  assert.equal(baseline.status, "ready");
  const snapshot = join(scratch, "snapshot"), recovered = join(scratch, "rollback");
  release("backup", state, snapshot);
  release("rollback", snapshot, recovered, String(baseline.schema));
  assert.deepEqual(release("health", recovered), baseline);
  console.log("Extracted runtime source provenance, anonymous isolation, private Gateway boundary and SQLite backup/rollback verified.");
} finally {
  app.kill();
  await exit;
  await rm(scratch, {recursive:true,force:true});
}
