import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function recordCompositor(page, output, play) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let startedAt;
  const path = await mkdtemp(join(tmpdir(), "jarvis-review-video-"));
  try {
    cdp.on("Page.screencastFrame", (frame) => {
      const now = frame.metadata.timestamp ?? Date.now() / 1000;
      if (frames.length < 480) frames.push({ bytes: frame.data, time: now });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, maxWidth: 1000, everyNthFrame: 1 });
    startedAt = Date.now();
    await play();
    await cdp.send("Page.stopScreencast");
    if (frames.length < 20) throw Error("Insufficient compositor frames: " + frames.length);
    const timeline = [];
    for (const [index, frame] of frames.entries()) {
      const name = index + ".jpg";
      await writeFile(join(path, name), Buffer.from(frame.bytes, "base64"));
      timeline.push("file '" + name + "'", "duration " + Math.max(0.012, (frames[index + 1]?.time ?? frame.time + 0.09) - frame.time));
    }
    timeline.push("file '" + (frames.length - 1) + ".jpg'");
    await writeFile(join(path, "timeline.txt"), timeline.join("\n") + "\n");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", join(path, "timeline.txt"),
      "-vf", "fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-an", "-c:v", "libx264",
      "-threads", "1", "-preset", "fast", "-crf", "21", "-movflags", "+faststart", output]);
    return { capturedFrames: frames.length, captureMs: Date.now() - startedAt, audio: "not recorded" };
  } finally {
    await cdp.detach().catch(() => {});
    await rm(path, { recursive: true, force: true });
  }
}

export async function measureParticles(browser, page, throttle) {
  const cdp = await page.context().newCDPSession(page);
  const system = await browser.newBrowserCDPSession();
  try {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    const before = (await system.send("SystemInfo.getProcessInfo")).processInfo;
    const pulse = await page.evaluate(async () => {
      const portrait = document.querySelector(".voice-stage .portrait");
      const first = Number(portrait.dataset.frames);
      const intervals = [];
      let last = await new Promise(requestAnimationFrame);
      const start = last;
      do {
        const now = await new Promise(requestAnimationFrame);
        intervals.push(now - last);
        last = now;
      } while (last - start < 2500);
      const sorted = intervals.toSorted((a, b) => a - b);
      return { seconds: (last - start) / 1000, portraitFrames: Number(portrait.dataset.frames) - first,
        animationFrames: intervals.length, p95Ms: Math.round(sorted[Math.ceil(sorted.length * .95) - 1]),
        points: Number(portrait.dataset.points), renderer: portrait.dataset.renderer };
    });
    const after = (await system.send("SystemInfo.getProcessInfo")).processInfo;
    const cpuSeconds = after.reduce((total, { id, cpuTime }) =>
      total + Math.max(0, cpuTime - (before.find((process) => process.id === id)?.cpuTime ?? cpuTime)), 0);
    const resident = await Promise.all(after.map(async ({ id }) => {
      const status = await readFile("/proc/" + id + "/status", "utf8").catch(() => "");
      return Number(/^VmRSS:\s+(\d+)/m.exec(status)?.[1]) || null;
    }));
    const gpu = (await system.send("SystemInfo.getInfo")).gpu.auxAttributes.glRenderer;
    return { ...pulse, throttle, gpu, chromiumCpuSeconds: Number(cpuSeconds.toFixed(2)),
      summedRssMiB: resident.some(Boolean) ? Math.round(resident.reduce((total, value) => total + value, 0) / 1024) : null };
  } finally {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => {});
    await cdp.detach();
    await system.detach();
  }
}
