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
  };
}

export async function copyState(source, destination, restore = false) {
  const sourceFile = join(privateStateDirectory(source), "gate.sqlite");
  const sourceInfo = await regular(sourceFile, 1_073_741_824);
  if (
    sourceInfo.uid !== process.getuid() ||
    typeof destination !== "string" ||
    !isAbsolute(destination)
  )
    throw Error("state ownership");
  await mkdir(destination, { mode: 0o700 });
  let completed = false;
  let input, output, outputFile;
  try {
    outputFile = join(privateStateDirectory(destination), "gate.sqlite");
    input = new DatabaseSync(sourceFile, { readOnly: true });
    await backup(input, outputFile);
    await chmod(outputFile, 0o600);
    output = new DatabaseSync(outputFile);
    if (output.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
      throw Error("database integrity");
    if (restore) {
      output.exec("BEGIN IMMEDIATE");
      try {
        output.exec("DELETE FROM sessions; DELETE FROM codes; DELETE FROM attempts;");
        output.exec("COMMIT");
      } catch (error) {
        output.exec("ROLLBACK");
        throw error;
      }
    }
    completed = true;
    return {
      status: restore ? "restored" : "backed_up",
      schema: output.prepare("PRAGMA user_version").get().user_version,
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
    } else if (["backup", "restore"].includes(command) && args.length === 2) {
      result = await copyState(args[0], args[1], command === "restore");
    } else throw Error("usage");
    console.log(JSON.stringify(result));
  } catch {
    console.error("Release operation rejected. Review RELEASE_CENTER.md and check inputs.");
    process.exitCode = 1;
  }
}
