import { access, readFile, stat, writeFile } from "node:fs/promises";
import { documentKind } from "./document-analysis.mjs";
import { inPrivateDirectory, localProcess } from "./local-process.mjs";

const formats = {
  "image.edit": ["png", "jpeg", "webp"],
  "video.edit": ["mp4", "webm"],
  "audio.edit": ["wav", "opus"],
};
const inputs = {
  png: ["image.edit", "png_pipe", (b) => b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))],
  jpeg: ["image.edit", "jpeg_pipe", (b) => b[0] === 255 && b[1] === 216],
  webp: ["image.edit", "webp_pipe", (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP"],
  mp4: ["video.edit", "mov", (b) => b.toString("ascii", 4, 8) === "ftyp"],
  webm: ["video.edit", "matroska", (b) => b.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex"))],
  wav: ["audio.edit", "wav", (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WAVE"],
  opus: ["audio.edit", "ogg", (b) => b.toString("ascii", 0, 4) === "OggS" && b.subarray(0, 256).includes("OpusHead")],
  mp3: ["audio.edit", "mp3", (b) => b.toString("ascii", 0, 3) === "ID3" || (b[0] === 255 && (b[1] & 224) === 224)],
};
export const localInputFormats = Object.keys(inputs);
const ffmpeg = (args, options) => localProcess("/usr/bin/ffmpeg", ["-nostdin", "-v", "error",
  "-filter_threads", "1", "-filter_complex_threads", "1", ...args], options);
const captionFont = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf";
const between = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const pixels = (value) => Number.isSafeInteger(value) && between(value, 2, 640) && value % 2 === 0;

export function mediaSettings(capability, data, captions) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const set = Object.keys(data);
  if (capability === "image.edit") {
    if (set.some((key) => !["width", "height", "crop"].includes(key)) || !pixels(data.width) || !pixels(data.height) ||
        typeof data.crop !== "boolean") return null;
    return { width: data.width, height: data.height, crop: data.crop };
  }
  if (capability !== "video.edit" && capability !== "audio.edit") return null;
  const video = capability === "video.edit";
  if (set.some((key) => !["start", "duration", ...(video ? ["caption", "captionFrom", "captionUntil", "compose"] : ["gain"])].includes(key)) ||
      !between(data.start, 0, 600) || !between(data.duration, 0.25, video ? 12 : 20)) return null;
  if (!video) return between(data.gain, 0, 2) ? { start: data.start, duration: data.duration, gain: data.gain } : null;
  const caption = data.caption ?? "";
  if (typeof caption !== "string" || caption.length > 120 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(caption) ||
      (caption && !captions) || (data.compose !== undefined && typeof data.compose !== "boolean")) return null;
  const captionFrom = data.captionFrom ?? 0, captionUntil = data.captionUntil ?? data.duration;
  if ((!caption.trim() && (data.captionFrom !== undefined || data.captionUntil !== undefined)) ||
      !between(captionFrom, 0, data.duration) ||
      !between(captionUntil, captionFrom + 0.1, data.duration)) return null;
  return { start: data.start, duration: data.duration, caption: caption.trim(),
    captionFrom, captionUntil, compose: data.compose === true };
}

const encoders = {
  png: ["-frames:v", "1", "-c:v", "png", "-f", "image2pipe"],
  jpeg: ["-frames:v", "1", "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe"],
  webp: ["-frames:v", "1", "-c:v", "libwebp", "-quality", "85", "-f", "webp"],
  mp4: ["-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-b:a", "64k", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4"],
  webm: ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "7", "-c:a", "libopus", "-b:a", "48k", "-f", "webm"],
  wav: ["-c:a", "pcm_s16le", "-rf64", "never", "-f", "wav"],
  opus: ["-c:a", "libopus", "-b:a", "48k", "-f", "ogg"],
};

export async function loadLocalMedia(enabled = process.env.JARVIS_MEDIA_LOCAL === "1") {
  if (!enabled) return null;
  const [available, filters] = await Promise.all([ffmpeg(["-encoders"]), ffmpeg(["-filters"])]);
  if (!available || !filters) return null;
  const supported = Object.keys(encoders).filter((format) => {
    const codecs = encoders[format].flatMap((arg, i, args) => ["-c:v", "-c:a"].includes(arg) ? [args[i + 1]] : []);
    return codecs.every((codec) => new RegExp(`\\b${codec}\\b`, "u").test(available.toString()));
  });
  const captions = /\bdrawtext\b/u.test(filters.toString()) &&
    await access(captionFont).then(() => true, () => false);
  async function run({ source, secondary, format, settings, capability, progress }, signal) {
    return inPrivateDirectory(async (cwd) => {
      const input = async (document, name) => {
        const entry = inputs[documentKind(document.name)];
        const bytes = Buffer.from(document.payload);
        if (!entry || entry[0] !== capability || bytes.length > 1024 * 1024 || !entry[2](bytes)) throw Error("media input");
        await writeFile(`${cwd}/${name}`, bytes, { mode: 0o600 });
        return ["-protocol_whitelist", "file,pipe", "-max_pixels", "2073600", "-threads", "1", "-f", entry[1], "-i", name];
      };
      const args = [...await input(source, "source")];
      if (secondary) args.push(...await input(secondary, "secondary"));
      const codec = ["-map_metadata", "-1", "-map_chapters", "-1", "-threads", "1"];
      const filter = [];
      let map = [];
      if (capability === "image.edit") {
        const { width, height, crop } = settings;
        filter.push(crop
          ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`
          : `scale=${width}:${height}:force_original_aspect_ratio=decrease`);
        map = ["-map", "0:v:0", "-an"];
      } else if (capability === "audio.edit") {
        args.push("-ss", String(settings.start), "-t", String(settings.duration));
        map = ["-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-af", `volume=${settings.gain}`];
      } else {
        const scale = "scale=320:240:force_original_aspect_ratio=decrease,pad=320:240:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=20";
        if (settings.caption) {
          await writeFile(`${cwd}/caption.txt`, settings.caption, { mode: 0o600 });
          filter.push(`drawtext=fontfile=${captionFont}:textfile=caption.txt:expansion=none:text_shaping=1:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.75:x=(w-tw)/2:y=h-th-12:enable='between(t,${settings.start + settings.captionFrom},${settings.start + settings.captionUntil})'`);
        }
        const complex = secondary ? `[0:v]${scale}[left];[1:v]${scale}[right];[left][right]hstack=shortest=1`
          : `[0:v]${scale}`;
        args.push("-filter_complex", complex + (filter.length ? "," + filter.join(",") : "") + "[out]",
          "-ss", String(settings.start), "-t", String(settings.duration));
        filter.length = 0;
        map = ["-map", "[out]", "-map", "0:a:0?", "-pix_fmt", "yuv420p", "-b:v", "550k"];
      }
      const onProgress = capability === "image.edit" || !progress ? null :
        (seconds) => progress(Math.min(seconds, settings.duration));
      const result = await ffmpeg(["-abort_on", "empty_output+empty_output_stream",
        ...(onProgress ? ["-progress", "pipe:3"] : []), ...args, ...map, ...codec, ...(filter.length ? ["-vf", filter.join(",")] : []),
        ...encoders[format], format === "wav" ? "output.wav" : "pipe:1"], { cwd, signal, onProgress });
      if (format !== "wav" || !result) return result;
      const path = `${cwd}/output.wav`;
      return (await stat(path)).size <= 2 * 1024 * 1024 ? await readFile(path) : null;
    });
  }
  return {
    captions,
    inputFormats: localInputFormats,
    acceptsUpload(kind, bytes) { return Object.hasOwn(inputs, kind) && inputs[kind][2](bytes); },
    adapters: Object.entries(formats).map(([capability, options]) => ({
      capability, formats: options.filter((format) => supported.includes(format)),
      revision: capability + "@1", id: "local-ffmpeg", model: "ffmpeg",
      transport: "local", priceMicros: 0, licensing: "operator-reviewed-FFmpeg-build",
      commercialUseEligible: true, dailyAttempts: 6, input: "asset", authorized: true,
      settings: (value) => mediaSettings(capability, value, captions),
      accepts: (document) => inputs[documentKind(document.name)]?.[0] === capability,
      run, validate: (bytes, format) => inputs[format]?.[2](bytes) === true,
    })).filter((adapter) => adapter.formats.length),
  };
}
