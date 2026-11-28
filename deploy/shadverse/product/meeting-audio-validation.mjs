import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const worker = fileURLToPath(new URL("./meeting-audio-worker.py", import.meta.url));
const maxBytes = 8 * 1024 * 1024;
const unavailable = { status: 503, error: "meeting_validator_unavailable" };
const canceled = { status: 409, error: "meeting_validation_canceled" };
const invalid = { status: 422, error: "meeting_audio_invalid" };

export async function loadMeetingAudioValidator(python = process.env.JARVIS_MEETING_AUDIO_PYTHON) {
  if (!python || !isAbsolute(python) || process.platform !== "linux") return null;
  let active = 0;
  async function run(mode, bytes, signal) {
    if (signal?.aborted) return { status: "canceled" };
    if (active >= 2) return { status: "busy" };
    active++;
    try {
      return await new Promise((resolve) => {
        const deadline = AbortSignal.timeout(7000);
        const child = spawn(python, ["-I", "-B", worker, mode], {
          env: { LANG: "C.UTF-8" }, stdio: ["pipe", "pipe", "ignore"],
          signal: signal ? AbortSignal.any([deadline, signal]) : deadline, killSignal: "SIGKILL",
        });
        const output = [];
        let received = 0;
        child.on("error", () => {});
        child.stdin.on("error", () => {});
        child.stdin.end(bytes);
        child.stdout.on("data", (chunk) => {
          received += chunk.length;
          if (received > 1024) child.kill("SIGKILL");
          else output.push(chunk);
        });
        child.on("close", (code) => {
          if (signal?.aborted) return resolve({ status: "canceled" });
          if (code !== 0 || received > 1024) return resolve({ status: "unavailable" });
          try {
            return resolve(JSON.parse(Buffer.concat(output)));
          } catch {
            return resolve({ status: "unavailable" });
          }
        });
      });
    } finally {
      active--;
    }
  }
  if ((await run("probe")).status !== "ready") return null;
  return {
    validate(bytes, state, signal) {
      if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes ||
          !["stopped", "interrupted"].includes(state)) return Promise.resolve({ status: "invalid" });
      return run(state === "stopped" ? "complete" : "interrupted", bytes, signal);
    },
  };
}

export function openMeetingAudioValidation({ validator, meetings, audio }) {
  const jobs = new Map();
  function authorized(owner, meeting, take) {
    const record = meetings.authorization(owner, meeting);
    const evidence = audio.read({ userId: owner }, take, true);
    return record?.consent && !record.withdrawn && evidence.meeting === meeting &&
      ["stopped", "interrupted"].includes(evidence.state) ? evidence : null;
  }
  return {
    available: Boolean(validator),
    cancel(session) {
      jobs.get(session.id)?.abort();
      return { status: 200, state: "canceled" };
    },
    async run(session, meeting, take, current, signal) {
      const evidence = authorized(session.userId, meeting, take);
      if (!current() || !evidence) return { status: 404, error: "meeting_audio_missing" };
      if (!validator) return unavailable;
      if (jobs.has(session.id) || jobs.size >= 2) return { status: 409, error: "meeting_validator_busy" };
      const { bytes } = audio.read(session, take, false);
      if (!bytes) return invalid;
      const controller = new AbortController();
      const admitted = AbortSignal.any([signal, controller.signal]);
      jobs.set(session.id, controller);
      function stillAdmitted() {
        return current() && authorized(session.userId, meeting, take);
      }
      const check = setInterval(() => { if (!stillAdmitted()) controller.abort(); }, 125);
      try {
        const result = await validator.validate(bytes, evidence.state, admitted);
        if (admitted.aborted || !stillAdmitted()) return canceled;
        if (result.status === "invalid") return invalid;
        if (!["complete", "recoverable_prefix"].includes(result.status)) return unavailable;
        return {
          status: 200, validation: result,
          provenance: { kind: "original", take, sha256: createHash("sha256").update(bytes).digest("hex") },
        };
      } finally {
        clearInterval(check);
        jobs.delete(session.id);
      }
    },
  };
}
