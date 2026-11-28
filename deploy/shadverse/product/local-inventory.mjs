import { execFile } from "node:child_process";
import { open, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
export async function privateInventoryConfig(path) {
  const file = await open(path);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || info.mode & 0o077 || info.size > 256_000)
      throw Error("Invalid inventory profile configuration.");
    return JSON.parse(await file.readFile("utf8"));
  } finally {
    await file.close();
  }
}

export async function loadLocalInventory(env, profile, excludedPorts, validate = () => true) {
  const bin = env[`JARVIS_${profile}_OPENCLAW`];
  if (bin === undefined) return null;
  const state = env[`JARVIS_${profile}_STATE`];
  const port = Number(env[`JARVIS_${profile}_PORT`]);
  if (
    !isAbsolute(bin) ||
    !state ||
    !isAbsolute(state) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    excludedPorts.includes(port) ||
    port === Number(env.PORT || 3000)
  )
    throw Error("Invalid local inventory configuration.");
  const root = await realpath(state);
  const folder = await stat(root);
  if (
    !folder.isDirectory() ||
    folder.uid !== process.getuid() ||
    folder.mode & 0o077 ||
    (env.JARVIS_STATE && root === (await realpath(env.JARVIS_STATE)))
  )
    throw Error("Invalid inventory profile directory.");
  const path = join(root, "openclaw.json");
  if (profile === "SKILLS" && env.JARVIS_DEVICES_STATE &&
      root === await realpath(env.JARVIS_DEVICES_STATE).catch(() => null))
    throw Error("Separate the skills and device inventory profiles.");
  const verify = async () => {
    if (await realpath(path) !== path) throw Error("Use a dedicated inventory config file.");
    const config = await privateInventoryConfig(path);
    const gateway = config.gateway;
    if (
      gateway?.port !== port ||
      gateway.bind !== "loopback" ||
      gateway.mode !== "local" ||
      gateway.auth?.mode !== "token" ||
      gateway.http?.endpoints?.responses?.enabled === true ||
      !validate(config)
    )
      throw Error("Expected an isolated loopback inventory Gateway.");
  };
  await verify();
  let active = 0;
  return async (method, params, signal, admit = () => true) => {
    if (active >= 2) throw Error("Local inventory busy.");
    active++;
    try {
      await verify();
      if (signal?.aborted || !admit()) throw Error("Local RPC is no longer authorized.");
      return await callLocalOpenClaw(bin, root, [
        "gateway",
        "call",
        method,
        "--port",
        String(port),
        "--timeout",
        "5000",
        "--json",
        ...(params ? ["--params", JSON.stringify(params)] : []),
      ], signal);
    } finally {
      active--;
    }
  };
}


export async function callLocalOpenClaw(bin, root, args, signal) {
  const { stdout } = await execute(bin, args, {
    cwd: root,
    env: {
      PATH: dirname(bin) + ":/usr/local/bin:/usr/bin:/bin",
      OPENCLAW_STATE_DIR: root,
      OPENCLAW_CONFIG_PATH: join(root, "openclaw.json"),
      NO_COLOR: "1",
      LANG: "C.UTF-8",
    },
    signal,
    timeout: 7000,
    maxBuffer: 128_000,
    killSignal: "SIGKILL",
  });
  return JSON.parse(stdout);
}
