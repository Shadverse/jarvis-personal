import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { loadMeetingAudioValidator, openMeetingAudioValidation } from "../meeting-audio-validation.mjs";

const hex = (value) => Buffer.from(value, "hex");
const cat = (...parts) => Buffer.concat(parts);
function elm(id, data) {
  assert.ok(data.length < 16383);
  const size = data.length < 127
    ? Buffer.from([128 + data.length])
    : Buffer.from([64 + (data.length >> 8), data.length & 255]);
  return cat(hex(id), size, data);
}
function fixture({
  second = 20, codec = "A_OPUS", clusterTime = "00", rate = "473b8000",
  channels = "01", extra = Buffer.alloc(0), tail = Buffer.alloc(0),
} = {}) {
  const block = (ms, packet = hex("f8fffe")) =>
    elm("a3", cat(Buffer.from([129, ms >> 8, ms & 255, 128]), packet));
  const head = elm("1a45dfa3", elm("4282", Buffer.from("webm")));
  const info = elm("1549a966", elm("2ad7b1", hex("0f4240")));
  const settings = cat(
    elm("d7", hex("01")), elm("83", hex("02")), elm("86", Buffer.from(codec)),
    elm("63a2", hex("4f707573486561640101000080bb0000000000")),
    elm("e1", cat(elm("b5", hex(rate)), elm("9f", hex(channels)))),
  );
  const cluster = elm("1f43b675", cat(elm("e7", hex(clusterTime)), block(0), tail.length ? tail : block(second)));
  return cat(head, hex("1853806701ffffffffffffff"), info, elm("1654ae6b", elm("ae", settings)), extra, cluster);
}

test("confined validation decodes Opus and rejects wrong codecs, malformed blocks and lost boundaries", async (t) => {
  let python;
  try {
    python = execFileSync("python3", ["-I", "-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).trim();
  } catch {
    return t.skip("Python not present");
  }
  const validator = await loadMeetingAudioValidator(python);
  assert.ok(validator, "the media worker must verify file, network and process denial");
  const source = fixture();
  const complete = await validator.validate(source, "stopped");
  assert.deepEqual(complete, {
    status: "complete", codec: "opus", channels: 1, sampleRate: 48000,
    durationMs: 40, decodedSamples: 1920, packets: 2, clusters: 1, segments: 1,
  });
  assert.equal((await validator.validate(fixture({ second: 250 }), "stopped")).segments, 2);
  const bad = [
    Buffer.from("webm"), hex("1a45dfa3"), fixture({ codec: "A_VORBIS" }),
    fixture({ second: 0 }), fixture({ second: 8 }), fixture({ rate: "472c4400" }),
    fixture({ channels: "03" }), fixture({ clusterTime: "0dbba0" }),
    fixture({ extra: elm("1941a469", hex("ab")) }),
    fixture({ tail: elm("a3", hex("81001486f8fffe")) }),
    fixture({ tail: elm("a3", hex("81001480ff")) }),
    Buffer.alloc(8 * 1024 * 1024 + 1),
  ];
  for (const bytes of bad)
    assert.equal((await validator.validate(bytes, "stopped")).status, "invalid");
  const truncated = source.subarray(0, -2);
  assert.equal((await validator.validate(truncated, "stopped")).status, "invalid");
  const prefix = await validator.validate(truncated, "interrupted");
  assert.equal(prefix.status, "recoverable_prefix");
  assert.equal(prefix.packets, 1);
  assert.equal((await validator.validate(source.subarray(0, 17), "interrupted")).status, "invalid");
  assert.equal((await validator.validate(source, "interrupted")).status, "recoverable_prefix");
  assert.equal((await validator.validate(source, "recording")).status, "invalid");
  assert.equal((await validator.validate(source, "stopped", AbortSignal.abort())).status, "canceled");
});

test("a running validation loses access on cancellation or withdrawal", async () => {
  let consent = true, signedIn = true, start;
  const bytes = fixture();
  const controller = new AbortController();
  const owner = { id: "session", userId: 1 };
  const gate = openMeetingAudioValidation({
    validator: {
      validate(_input, _state, signal) {
        return new Promise((resolve) => {
          signal.addEventListener("abort", () => resolve({ status: "canceled" }), { once: true });
          start();
        });
      },
    },
    meetings: { authorization: (id) => id === 1 && { consent: 1, withdrawn: !consent } },
    audio: {
      read: (_session, _take, manifest) => manifest ? { meeting: "m", state: "stopped" } : { bytes },
    },
  });
  async function run() {
    const ready = new Promise((resolve) => { start = resolve; });
    const pending = gate.run(owner, "m", "a", () => signedIn, controller.signal);
    await ready;
    return { pending };
  }
  const first = await run();
  assert.equal((await gate.run({ id: "guest", userId: 2 }, "m", "a", () => true, controller.signal)).status, 404);
  gate.cancel(owner);
  assert.equal((await first.pending).error, "meeting_validation_canceled");
  const second = await run();
  consent = false;
  assert.equal((await second.pending).error, "meeting_validation_canceled");
  assert.equal((await gate.run(owner, "m", "a", () => true, controller.signal)).status, 404);
  consent = true;
  const third = await run();
  signedIn = false;
  assert.equal((await third.pending).error, "meeting_validation_canceled");
  assert.equal((await gate.run(owner, "m", "a", () => signedIn, controller.signal)).status, 404);
});
