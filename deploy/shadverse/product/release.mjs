import { createHash, createPublicKey, verify } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, lstat, mkdir, readFile, rm, rmdir } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { privateStateDirectory } from "./auth.mjs";

const versionPattern =
  /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-([a-z][a-z0-9-]{0,23})\.(0|[1-9]\d{0,5}))?$/u;
const moduleName = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/u;
const digestPattern = /^[a-f0-9]{64}$/u;

function version(value) {
  return typeof value === "string" ? versionPattern.exec(value) : null;
}

function compare(left, right) {
  for (let index = 1; index < 4; index++) {
    const order = Number(left[index]) - Number(right[index]);
    if (order) return Math.sign(order);
  }
  if (!left[4] || !right[4]) return Number(!left[4]) - Number(!right[4]);
  if (left[4] !== right[4]) return left[4] < right[4] ? -1 : 1;
  return Math.sign(Number(left[5]) - Number(right[5]));
}

async function regular(path, max) {
  if (typeof path !== "string" || !isAbsolute(path)) throw Error("path");
  const info = await lstat(path);
  if (!info.isFile() || info.size === 0 || info.size > max) throw Error("file");
  return info;
}

function versions(entries) {
  return (
    entries &&
    typeof entries === "object" &&
    !Array.isArray(entries) &&
    Object.keys(entries).length <= 50 &&
    Object.entries(entries).every(([name, release]) => moduleName.test(name) && version(release))
  );
}

export async function verifyRelease({
  manifest,
  signature,
  key,
  artifact,
  currentVersion,
  schema,
  channel,
}) {
  await regular(manifest, 64_000);
  await regular(signature, 64);
  await regular(key, 4096);
  const bytes = await readFile(manifest);
  const signatureBytes = await readFile(signature);
  const publicKey = createPublicKey(await readFile(key));
  if (
    publicKey.asymmetricKeyType !== "ed25519" ||
    signatureBytes.length !== 64 ||
    !verify(null, bytes, publicKey, signatureBytes)
  )
    throw Error("signature");
  const release = JSON.parse(bytes);
  const next = version(release?.version);
  const current = version(currentVersion);
  const min = version(release?.compatibility?.minVersion);
  const max = version(release?.compatibility?.maxVersionExclusive);
  const lowestSchema = release?.compatibility?.minSchema;
  const highestSchema = release?.compatibility?.maxSchema;
  if (
    release?.format !== 1 ||
    !["stable", "preview"].includes(channel) ||
    channel !== release.channel ||
    !next ||
    Boolean(next[4]) !== (channel === "preview") ||
    !current ||
    !min ||
    !max ||
    compare(next, current) <= 0 ||
    compare(current, min) < 0 ||
    compare(current, max) >= 0 ||
    ![schema, lowestSchema, highestSchema].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) ||
    schema < lowestSchema ||
    schema > highestSchema ||
    !versions(release.components) ||
    !versions(release.providers)
  )
    throw Error("compatibility");
  const file = await regular(artifact, 1_073_741_824);
  if (file.size !== release.artifact?.bytes || !digestPattern.test(release.artifact?.sha256 ?? ""))
    throw Error("artifact");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(artifact)) hash.update(chunk);
  if (hash.digest("hex") !== release.artifact.sha256) throw Error("integrity");
  return {
    status: "verified",
    version: release.version,
    channel,
    sha256: release.artifact.sha256,
    components: release.components,
    providers: release.providers,
    ...("targetSchema" in release ? { targetSchema: release.targetSchema } : {}),
    ...("sourceCommit" in release ? { sourceCommit: release.sourceCommit } : {}),
  };
}

async function databasePath(directory) {
  const file = join(privateStateDirectory(directory), "gate.sqlite");
  const info = await regular(file, 1_073_741_824);
  if (info.uid !== process.getuid()) throw Error("state ownership");
  return file;
}

const schemaOf = (db) => db.prepare("PRAGMA user_version").get().user_version;
function ready(db) {
  if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get())
    throw Error("database integrity");
}

export async function inspectState(directory) {
  const db = new DatabaseSync(await databasePath(directory), { readOnly: true });
  try {
    ready(db);
    db.prepare("SELECT id FROM users LIMIT 1").get();
    return { status: "ready", schema: schemaOf(db) };
  } finally {
    db.close();
  }
}

export function copyState(source, destination, restore = false) {
  return copyPrivateState(source, destination, restore);
}

async function copyPrivateState(source, destination, restore, { expectedSchema, release } = {}) {
  const sourceFile = await databasePath(source);
  if (typeof destination !== "string" || !isAbsolute(destination)) throw Error("state ownership");
  await mkdir(destination, { mode: 0o700 });
  let completed = false;
  let input, output, outputFile;
  try {
    outputFile = join(privateStateDirectory(destination), "gate.sqlite");
    input = new DatabaseSync(sourceFile, { readOnly: true });
    await backup(input, outputFile);
    await chmod(outputFile, 0o600);
    output = new DatabaseSync(outputFile);
    ready(output);
    if (expectedSchema !== undefined && schemaOf(output) !== expectedSchema)
      throw Error("snapshot schema changed");
    if (restore) {
      output.exec("BEGIN IMMEDIATE");
      try {
        output.exec("DELETE FROM sessions; DELETE FROM codes; DELETE FROM attempts;");
        const present = output.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
        if (present.get("plan_codes"))
          output.prepare("UPDATE plan_codes SET revoked=? WHERE redeemed IS NULL AND revoked IS NULL").run(Date.now());
        if (present.get("account_recovery")) output.exec("DELETE FROM account_recovery");
        if (present.get("meeting_audio"))
          output.exec("UPDATE meeting_audio SET state='interrupted',session=NULL WHERE session IS NOT NULL");
        if (present.get("studio_jobs"))
          output.exec("UPDATE studio_jobs SET state='canceled' WHERE state IN ('queued','running')");
        if (present.get("personal_skills")) output.exec("UPDATE personal_skills SET approved=NULL");
        if (present.get("executable_skill_reviews")) {
          output.prepare("UPDATE executable_skill_reviews SET revoked=? WHERE revoked IS NULL").run(Date.now());
        }
        if (release) {
          output.exec(`
            CREATE INDEX IF NOT EXISTS jarvis_session_user_expiry ON sessions(user,expires);
            CREATE TABLE jarvis_release_migrations (
              schema INTEGER PRIMARY KEY, version TEXT NOT NULL, commit_hash TEXT NOT NULL,
              artifact_digest TEXT NOT NULL
            );
            PRAGMA user_version=1;
          `);
          output.prepare("INSERT INTO jarvis_release_migrations VALUES (1,?,?,?)")
            .run(release.version, release.sourceCommit, release.sha256);
          ready(output);
        }
        output.exec("COMMIT");
      } catch (error) {
        output.exec("ROLLBACK");
        throw error;
      }
    }
    completed = true;
    return {
      status: release ? "prepared" : restore ? "restored" : "backed_up",
      schema: schemaOf(output),
    };
  } finally {
    output?.close();
    input?.close();
    if (!completed) {
      if (outputFile) await rm(outputFile, { force: true });
      await rmdir(destination).catch(() => {});
    }
  }
}

export async function prepareRelease(source, destination, verification) {
  const db = new DatabaseSync(await databasePath(source), { readOnly: true });
  let schema;
  try {
    schema = schemaOf(db);
  } finally {
    db.close();
  }
  const release = await verifyRelease({ ...verification, schema });
  if (schema !== 0 || release.targetSchema !== 1 ||
      typeof release.sourceCommit !== "string" || !/^[a-f0-9]{40}$/u.test(release.sourceCommit))
    throw Error("unsupported release migration");
  const prepared = await copyPrivateState(source, destination, true, { expectedSchema: schema, release });
  return { ...prepared, release };
}

export function rollbackState(snapshot, destination, expectedSchema) {
  if (!Number.isSafeInteger(expectedSchema) || expectedSchema < 0)
    throw Error("expected rollback schema");
  return copyPrivateState(snapshot, destination, true, { expectedSchema });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  try {
    const [command, ...args] = process.argv.slice(2);
    let result;
    if (command === "verify" && args.length === 7) {
      const [manifest, signature, key, artifact, currentVersion, schemaArg, channel] = args;
      result = await verifyRelease({
        manifest,
        signature,
        key,
        artifact,
        currentVersion,
        schema: /^\d+$/u.test(schemaArg) ? Number(schemaArg) : NaN,
        channel,
      });
    } else if (command === "prepare" && args.length === 8) {
      const [source, destination, manifest, signature, key, artifact, currentVersion, channel] = args;
      result = await prepareRelease(source, destination, { manifest, signature, key, artifact, currentVersion, channel });
    } else if (command === "health" && args.length === 1) {
      result = await inspectState(args[0]);
    } else if (command === "rollback" && args.length === 3 && /^\d+$/u.test(args[2])) {
      result = await rollbackState(args[0], args[1], Number(args[2]));
    } else if (["backup", "restore"].includes(command) && args.length === 2) {
      result = await copyState(args[0], args[1], command === "restore");
    } else throw Error("usage");
    console.log(JSON.stringify(result));
  } catch {
    console.error("Release operation rejected. Review RELEASE_CENTER.md and check inputs.");
    process.exitCode = 1;
  }
}
