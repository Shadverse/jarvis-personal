import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const sandbox = fileURLToPath(new URL("./local-process-sandbox.py", import.meta.url));

export async function inPrivateDirectory(operation) {
  const folder = await mkdtemp(join(tmpdir(), "jarvis-worker-"));
  try { return await operation(folder); }
  finally { await rm(folder, { recursive: true, force: true }); }
}

export function localProcess(binary, args, { cwd, signal, maxBytes = 2 * 1024 * 1024, onProgress } = {}) {
  if (process.platform !== "linux" || signal?.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const budget = AbortSignal.timeout(12_000);
    const child = spawn("/usr/bin/prlimit", [
      "--as=805306368", "--cpu=8:9", "--fsize=8388608", "--nofile=64", "--core=0", "--", "/usr/bin/python3", "-I", "-B", sandbox, binary, ...args,
    ], {
      cwd, env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", OMP_THREAD_LIMIT: "1" },
      stdio: ["ignore", "pipe", "ignore", ...(onProgress ? ["pipe"] : [])], signal: signal ? AbortSignal.any([signal, budget]) : budget,
      killSignal: "SIGKILL",
    });
    let size = 0;
    const chunks = [];
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) child.kill("SIGKILL");
      else chunks.push(chunk);
    });
    if (onProgress) {
      let pending = "";
      child.stdio[3].setEncoding("utf8");
      child.stdio[3].on("data", (chunk) => {
        pending += chunk;
        const lines = pending.split("\n");
        pending = lines.pop().slice(-128);
        for (const line of lines) {
          const match = /^out_time_us=(\d{1,12})$/u.exec(line);
          if (match) onProgress(Number(match[1]) / 1_000_000);
        }
      });
    }
    child.on("error", () => {});
    child.on("close", (code) => resolve(code === 0 && size <= maxBytes ? Buffer.concat(chunks) : null));
  });
}
