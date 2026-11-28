import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addUser, getSession, invite, login, openStore } from "../auth.mjs";
import { copyState, verifyRelease } from "../release.mjs";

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
