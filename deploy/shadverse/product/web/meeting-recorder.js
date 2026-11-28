const mime = "audio/webm;codecs=opus";
const requestMs = 6000;

export function createMeetingRecorder({ api, visible, render }) {
  let current = null, state = "stopped";

  function request(body) {
    return api("meeting-audio", body, AbortSignal.timeout(requestMs));
  }
  function publish(next) {
    state = next;
    render();
  }
  function release(take) {
    clearInterval(take.pulse);
    clearTimeout(take.deadline);
    take.stream?.getTracks().forEach((track) => track.stop());
  }
  function abandon(take, next, operation) {
    if (current !== take) return;
    current = null;
    try {
      if (take.recorder && take.recorder.state !== "inactive") take.recorder.stop();
    } catch {
      // The browser can report an invalid recorder state just before teardown.
    } finally {
      release(take);
    }
    publish(next);
    if (take.id) void request({ operation, id: take.id }).catch(() => {});
  }

  async function start(meeting, consent) {
    if (current || !consent || !visible()) return;
    if (!globalThis.MediaRecorder?.isTypeSupported(mime) || !navigator.mediaDevices?.getUserMedia) {
      publish("failed");
      return;
    }
    const take = { queue: Promise.resolve(), upcoming: 0, seq: 0, busy: true };
    current = take;
    publish("requesting");
    try {
      take.permittedAt = performance.now();
      const permit = await request({ operation: "start", id: meeting, mime, consent });
      take.id = permit.id;
      if (current !== take || !visible()) {
        void request({ operation: "cancel", id: take.id }).catch(() => {});
        return;
      }
      take.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (current !== take || !visible()) {
        release(take);
        return;
      }
      await request({ operation: "pulse", id: take.id });
      if (current !== take || !visible()) {
        release(take);
        return;
      }
      take.begin = performance.now();
      const recorder = new MediaRecorder(take.stream, { mimeType: mime, audioBitsPerSecond: 32_000 });
      take.recorder = recorder;
      recorder.addEventListener("dataavailable", ({ data }) => {
        if (current !== take || !data.size || take.skipTail) return;
        if (!visible() || data.size > permit.chunkBytes || take.upcoming >= 3) {
          abandon(take, "failed", "interrupt");
          return;
        }
        const elapsed = Math.min(permit.maxDurationMs, Math.round(performance.now() - take.begin));
        take.upcoming++;
        take.queue = take.queue.then(async () => {
          if (current !== take) return;
          const raw = new Uint8Array(await data.arrayBuffer());
          if (current !== take) return;
          let binary = "";
          for (const byte of raw) binary += String.fromCharCode(byte);
          await request({ operation: "chunk", id: take.id, seq: take.seq, elapsed, data: btoa(binary) });
          take.seq++;
        }).catch(() => abandon(take, "failed", "interrupt")).finally(() => { take.upcoming--; });
      });
      recorder.addEventListener("error", () => abandon(take, "failed", "interrupt"));
      take.stream.getAudioTracks().forEach((track) =>
        track.addEventListener("ended", () => {
          if (!take.stopping) abandon(take, "failed", "interrupt");
        }, { once: true }));
      take.pulse = setInterval(async () => {
        try {
          if (current === take) await request({ operation: "pulse", id: take.id });
        } catch {
          abandon(take, "failed", "interrupt");
        }
      }, 3000);
      // Leave enough time to flush the last chunk before the server's independent deadline.
      take.deadline = setTimeout(() => {
        if (take.busy) abandon(take, "failed", "interrupt");
        else void change("stop");
      }, Math.max(0, permit.maxDurationMs - (performance.now() - take.permittedAt) - 8000));
      recorder.start(2000);
      take.busy = false;
      publish("recording");
    } catch (error) {
      abandon(take, error.name === "NotAllowedError" ? "denied" : "failed", "cancel");
    }
  }

  async function change(operation) {
    const take = current;
    if (!take) return;
    if (operation === "cancel") {
      abandon(take, "stopped", "cancel");
      return;
    }
    if (take.busy || !take.recorder) return;
    take.busy = true;
    const recorder = take.recorder;
    try {
      if (operation === "resume") {
        await request({ operation, id: take.id });
        if (current !== take) return;
        recorder.resume();
        take.stream.getAudioTracks().forEach((track) => { track.enabled = true; });
        publish("recording");
      } else {
        const event = operation === "pause" ? "pause" : "stop";
        const completed = new Promise((resolve) => recorder.addEventListener(event, resolve, { once: true }));
        if (operation === "pause") {
          recorder.requestData();
          recorder.pause();
          take.stream.getAudioTracks().forEach((track) => { track.enabled = false; });
        } else {
          take.stopping = true;
          take.skipTail = recorder.state === "paused";
          recorder.stop();
          release(take);
        }
        await Promise.race([completed, new Promise((_, reject) => setTimeout(() => reject(Error("recorder timeout")), requestMs))]);
        await take.queue;
        if (current !== take) return;
        await request({ operation, id: take.id });
        if (current !== take) return;
        if (operation === "stop") current = null;
        publish(operation === "stop" ? "stopped" : "paused");
      }
    } catch {
      abandon(take, "failed", "interrupt");
    } finally {
      take.busy = false;
    }
  }
  return {
    start, change,
    state: () => state,
    active: () => Boolean(current),
    leave() { if (current) abandon(current, "stopped", current.recorder ? "interrupt" : "cancel"); },
  };
}
