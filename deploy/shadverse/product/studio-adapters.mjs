import { documentReport, reportTypes } from "./document-report.mjs";
import { normalizeVisionImage } from "./vision-image.mjs";

export const report = "document.report";
export const mediaFormats = {
  "image.generate": { png: "image/png" },
  "video.generate": { webm: "video/webm", mp4: "video/mp4" },
  "audio.generate": { wav: "audio/wav", opus: "audio/ogg" },
  "music.generate": { wav: "audio/wav", opus: "audio/ogg" },
};
export const artifactTypes = Object.assign({ jpeg: "image/jpeg", webp: "image/webp" }, reportTypes, ...Object.values(mediaFormats));
export const maxArtifactBytes = 2 * 1024 * 1024;

const key = /^[a-zA-Z0-9][a-zA-Z0-9_.:/@-]{0,79}$/u;

export function reportAdapter(processor) {
  const formats = (processor?.write ?? []).filter((format) => Object.hasOwn(reportTypes, format));
  if (!formats.length) return null;
  return {
    id: "local-documents", revision: "document-report@1", model: "document-worker",
    transport: "local", authorized: true, priceMicros: 0, commercialUseEligible: true,
    licensing: "operator-reviewed-document-worker", dailyAttempts: 10, capability: report, formats,
    async run({ source, format, rtl }, signal) {
      const result = await documentReport(source, processor, format, rtl, signal);
      return result.bytes;
    },
    // documentReport validates the full output using the existing format checks.
    validate: (bytes) => Buffer.isBuffer(bytes),
  };
}

// Only wired application code can register an adapter. Browser data can select
// an admitted entry by ID and model, but cannot define its transport or code.
export function admitStudioAdapter(adapter, now = Date.now()) {
  if (!Object.hasOwn(mediaFormats, adapter?.capability)) return null;
  const supported = mediaFormats[adapter.capability];
  if (
    [adapter.id, adapter.revision, adapter.model].some((value) => typeof value !== "string" || !key.test(value)) ||
    !["local", "isolated"].includes(adapter.transport) || adapter.authorized !== true ||
    adapter.commercialUseEligible !== true || adapter.priceMicros !== 0 ||
    typeof adapter.licensing !== "string" || !adapter.licensing.trim() || adapter.licensing.length > 160 ||
    adapter.retentionReviewed !== true || adapter.noPaidFallbacks !== true ||
    !Number.isSafeInteger(adapter.expires) || adapter.expires <= now ||
    !Number.isSafeInteger(adapter.dailyAttempts) || adapter.dailyAttempts < 1 || adapter.dailyAttempts > 10 ||
    !Array.isArray(adapter.formats) || !adapter.formats.length ||
    adapter.formats.some((format) => typeof format !== "string" || !Object.hasOwn(supported, format)) ||
    typeof adapter.run !== "function" || typeof adapter.validate !== "function"
  ) return null;
  return { ...adapter, formats: [...new Set(adapter.formats)] };
}

export function validatedStudioBytes(adapter, format, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxArtifactBytes ||
      adapter.validate(bytes, format) !== true) return null;
  // A pinned media validator must also pass the container's download type check.
  if (format === "wav" && (bytes.length < 44 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.readUInt32LE(4) + 8 !== bytes.length || bytes.toString("ascii", 8, 12) !== "WAVE")) return null;
  if (format === "opus" && (bytes.length < 27 || bytes.toString("ascii", 0, 4) !== "OggS" ||
      !bytes.subarray(0, 256).includes("OpusHead"))) return null;
  if (format === "webm" && (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x1a45dfa3)) return null;
  if (format === "mp4" && (bytes.length < 16 || bytes.toString("ascii", 4, 8) !== "ftyp" ||
      bytes.readUInt32BE(0) < 16 || bytes.readUInt32BE(0) > bytes.length)) return null;
  if (format !== "png") return bytes;
  const clean = normalizeVisionImage(bytes.toString("base64"), maxArtifactBytes, 768);
  return clean ? Buffer.from(clean, "base64") : null;
}
