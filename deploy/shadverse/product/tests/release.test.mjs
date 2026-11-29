import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openActions } from "../actions.mjs";
import { openPlanCodes } from "../plan-codes.mjs";
import { openDocuments } from "../documents.mjs";
import { openSkillApprovals } from "../skill-review.mjs";
import { openStudio } from "../studio.mjs";
import { addUser, getSession, invite, issueRecovery, login, openStore } from "../auth.mjs";
import { copyState, inspectState, prepareRelease, rollbackState, verifyRelease } from "../release.mjs";

test("an offline release requires a trusted signature and matching compatible artifact", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-release-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const options = {
    manifest: join(dir, "manifest"),
    signature: join(dir, "signature"),
    key: join(dir, "key"),
    artifact: join(dir, "artifact"),
    currentVersion: "1.2.0",
    schema: 4,
    channel: "stable",
  };
  const payload = Buffer.from("offline synthetic archive");
  const metadata = {
    format: 1,
    channel: "stable",
    version: "1.2.1",
    compatibility: {
      minVersion: "1.0.0",
      maxVersionExclusive: "2.0.0",
      minSchema: 3,
      maxSchema: 5,
    },
    artifact: { bytes: payload.length, sha256: createHash("sha256").update(payload).digest("hex") },
    components: { product: "1.2.1" },
    providers: {},
  };
  const bytes = Buffer.from(JSON.stringify(metadata));
  await writeFile(options.manifest, bytes);
  await writeFile(options.signature, sign(null, bytes, privateKey));
  await writeFile(options.key, publicKey.export({ type: "spki", format: "pem" }));
  await writeFile(options.artifact, payload);
  assert.equal((await verifyRelease(options)).version, "1.2.1");
  await assert.rejects(verifyRelease({ ...options, schema: 6 }), /compatibility/);
  await assert.rejects(verifyRelease({ ...options, channel: "preview" }), /compatibility/);
  await assert.rejects(verifyRelease({ ...options, currentVersion: "1.2.1" }), /compatibility/);
  const corrupt = Buffer.from(payload);
  corrupt[0] ^= 1;
  await writeFile(options.artifact, corrupt);
  await assert.rejects(verifyRelease(options), /integrity/);
  await writeFile(options.manifest, bytes + "\n");
  await assert.rejects(verifyRelease(options), /signature/);
});

test("backup captures live SQLite state and restore removes ephemeral authorization in a fresh copy", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "jarvis-state-copy-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "original"),
    saved = join(root, "backup"),
    restored = join(root, "restored");
  await mkdir(source, { mode: 0o700 });
  const sourceDb = openStore(source);
  t.after(() => sourceDb.close());
  const password = randomUUID();
  await addUser(sourceDb, "creator", password, "creator");
  const first = await login(sourceDb, "creator", password);
  invite(sourceDb);
  sourceDb.exec(
    "PRAGMA user_version=4; CREATE TABLE fixture (text TEXT); INSERT INTO fixture VALUES ('آزمون');",
  );
  assert.deepEqual(await copyState(source, saved), { status: "backed_up", schema: 4 });
  await assert.rejects(copyState(source, saved), { code: "EEXIST" });
  assert.deepEqual(await copyState(saved, restored, true), { status: "restored", schema: 4 });
  const database = openStore(restored);
  try {
    assert.equal(database.prepare("SELECT text FROM fixture").get().text, "آزمون");
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM codes").get().n, 0);
    assert.equal(getSession(database, "__Host-jarvis=" + first.id), undefined);
    assert.ok(await login(database, "creator", password));
  } finally {
    database.close();
  }
  assert.ok(getSession(sourceDb, "__Host-jarvis=" + first.id));
  assert.equal(sourceDb.prepare("SELECT COUNT(*) AS n FROM codes").get().n, 1);
});


test("signed preparation and rollback preserve documents and Studio artifacts in independent schemas", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "jarvis-migrate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = join(root, "original");
  const snapshot = join(root, "snapshot");
  const prepared = join(root, "prepared");
  const rollback = join(root, "rollback");
  const source = openStore(original);
  t.after(() => source.close());
  const password = randomUUID();
  await addUser(source, "creator", password, "creator");
  const session = await login(source, "creator", password);
  assert.ok(issueRecovery(source, "creator"));
  const owner = source.prepare("SELECT id FROM users WHERE name=?").get("creator").id;
  await addUser(source, "fixture-member", password, "member", invite(source));
  const memberId = source.prepare("SELECT id FROM users WHERE name='fixture-member'").get().id;
  const plans = openPlanCodes(source);
  const date = new Date(Date.now() + 31 * 86400_000).toISOString().slice(0, 10);
  const planOffer = { account: "fixture-member", plan: "pro", term: "monthly", date };
  assert.equal(plans.redeem(memberId, plans.issue(planOffer).code).plan, "pro");
  const pendingPlanCode = plans.issue({ ...planOffer, plan: "ultra" }).code;
  openActions(source);
  const documents = openDocuments(source, null);
  const uploaded = Buffer.from("حفظ بایت‌های آزمایشی");
  await documents.change(owner, { operation: "add", name: "source.txt", content: uploaded.toString("base64") });
  const doc = documents.list(owner)[0];
  openStudio(source, documents, null);
  const artifact = Buffer.from("opaque artifact bytes for the snapshot fixture");
  source.prepare(`INSERT INTO studio_jobs (id,owner,source,format,rtl,created,state,attempts,result)
    VALUES ('synthetic-artifact',?,?, 'docx',1,0,'completed',1,?)`).run(owner, doc.id, artifact);
  const skill = openSkillApprovals(source);
  const digest = "a".repeat(64);
  assert.equal((await skill.change(owner, {
    operation: "review", skill: "fixture", version: "1.0.0", digest, permissions: ["workspace.read_owned"],
  }, async () => [{ id: "fixture", version: "1.0.0", digest, status: "eligible" }],
  () => true, new AbortController().signal)).status, 200);
  source.prepare(`INSERT INTO studio_jobs (id,owner,source,format,rtl,created,state,attempts)
    VALUES ('pending',?,?, 'docx',1,0,'queued',1)`).run(owner, doc.id);
  assert.deepEqual(await copyState(original, snapshot), { status: "backed_up", schema: 0 });

  const pair = generateKeyPairSync("ed25519");
  const payload = Buffer.from("offline synthetic source archive");
  const commit = "f".repeat(40);
  const options = {
    manifest: join(root, "manifest"), signature: join(root, "signature"),
    key: join(root, "trusted.pub"), artifact: join(root, "source.tar"),
    currentVersion: "1.0.0", channel: "preview",
  };
  const data = {
    format: 1, channel: "preview", version: "1.1.0-preview.1", targetSchema: 1, sourceCommit: commit,
    compatibility: { minVersion: "1.0.0", maxVersionExclusive: "1.1.0", minSchema: 0, maxSchema: 0 },
    components: { product: "1.1.0-preview.1" }, providers: {},
    artifact: { bytes: payload.length, sha256: createHash("sha256").update(payload).digest("hex") },
  };
  const manifest = Buffer.from(JSON.stringify(data));
  await writeFile(options.manifest, manifest);
  await writeFile(options.signature, sign(null, manifest, pair.privateKey));
  await writeFile(options.key, pair.publicKey.export({ type: "spki", format: "pem" }));
  await writeFile(options.artifact, Buffer.alloc(payload.length, 1));
  await assert.rejects(prepareRelease(snapshot, prepared, options), /integrity/);
  await writeFile(options.artifact, payload);
  assert.equal((await prepareRelease(snapshot, prepared, options)).status, "prepared");
  assert.deepEqual(await inspectState(prepared), { status: "ready", schema: 1 });
  const preparedGate = openStore(prepared);
  try {
    assert.equal(preparedGate.prepare("SELECT COUNT(*) AS n FROM account_recovery").get().n, 0);
    assert.equal(source.prepare("SELECT COUNT(*) AS n FROM account_recovery").get().n, 1);
  } finally {
    preparedGate.close();
  }
  assert.deepEqual(await inspectState(original), { status: "ready", schema: 0 });
  assert.ok(getSession(source, "__Host-jarvis=" + session.id));
  assert.equal(skill.view(owner).reviews[0].revoked, null);
  assert.equal(source.prepare("SELECT state FROM studio_jobs WHERE id='pending'").get().state, "queued");
  await assert.rejects(rollbackState(snapshot, rollback, 1), /snapshot schema changed/);
  assert.deepEqual(await rollbackState(snapshot, rollback, 0), { status: "restored", schema: 0 });

  for (const [dir, migrated] of [[prepared, true], [rollback, false]]) {
    const db = openStore(dir);
    try {
      const restoredPlans = openPlanCodes(db);
      assert.equal(restoredPlans.read(memberId).plan, "pro");
      assert.equal(restoredPlans.redeem(memberId, pendingPlanCode), null);
      assert.ok(restoredPlans.view().some(({ revoked, plan }) => revoked && plan === "ultra"));
      const stored = openDocuments(db, null).get(owner, doc.id);
      assert.deepEqual(Buffer.from(stored.payload), uploaded);
      assert.deepEqual(Buffer.from(db.prepare("SELECT result FROM studio_jobs WHERE id='synthetic-artifact'").get().result), artifact);
      assert.equal(getSession(db, "__Host-jarvis=" + session.id), undefined);
      assert.ok(openSkillApprovals(db).view(owner).reviews[0].revoked);
      assert.equal(db.prepare("SELECT state FROM studio_jobs WHERE id='pending'").get().state, "canceled");
      const record = db.prepare("SELECT name FROM sqlite_schema WHERE name='jarvis_release_migrations'").get();
      if (migrated) {
        assert.equal(db.prepare("SELECT commit_hash FROM jarvis_release_migrations").get().commit_hash, commit);
      } else assert.equal(record, undefined);
    } finally {
      db.close();
    }
  }
});
