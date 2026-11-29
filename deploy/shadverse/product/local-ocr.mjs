import { readdir, writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { normalizeMemoryText } from "./memory-context.mjs";
import { inPrivateDirectory, localProcess } from "./local-process.mjs";

const images = ["png", "jpeg", "webp"];
export async function loadLocalOcr(dir = process.env.JARVIS_OCR_TESSDATA) {
  if (!dir || !isAbsolute(dir)) return null;
  const args = ["--tessdata-dir", dir];
  const tesseract = (parameters, options) => localProcess("/usr/bin/tesseract", [...args, ...parameters], options);
  const probe = await tesseract(["--list-langs"]);
  if (!probe) return null;
  const installed = probe.toString().split(/\r?\n/u);
  const languages = ["fas", "eng"].filter((lang) => installed.includes(lang));
  if (!languages.length) return null;
  const pdf = Boolean(await localProcess("/usr/bin/pdftoppm", ["-v"]));
  let busy = false;

  async function extract(bytes, kind, lang, requestSignal) {
    if (!languages.includes(lang) || !(images.includes(kind) || (kind === "pdf" && pdf))) return { error: "ocr_unavailable" };
    if (!bytes.length || bytes.length > 1024 * 1024 ||
        (kind === "pdf" && bytes.toString("ascii", 0, 5) !== "%PDF-")) return { error: "file_invalid" };
    if (busy) return { error: "file_busy" };
    busy = true;
    const deadline = AbortSignal.timeout(24_000);
    const signal = requestSignal ? AbortSignal.any([requestSignal, deadline]) : deadline;
    try {
      return await inPrivateDirectory(async (cwd) => {
        await writeFile(`${cwd}/source`, bytes, { mode: 0o600 });
        let pages = ["source"], truncated = false;
        if (kind === "pdf") {
          const rendered = await localProcess("/usr/bin/pdftoppm", ["-f", "1", "-l", "4",
            "-scale-to", "1600", "-png", "source", "page"], { cwd, signal });
          if (!rendered) return { error: "ocr_failed" };
          pages = (await readdir(cwd)).filter((name) => /^page-\d+\.png$/u.test(name)).sort();
          truncated = pages.length > 3;
          pages = pages.slice(0, 3);
        }
        const passages = [];
        for (const [index, page] of pages.entries()) {
          const output = await tesseract([page, "stdout", "-l", lang, "--psm", kind === "pdf" && lang === "eng" ? "6" : "11", "-c", "tessedit_create_tsv=1"],
            { cwd, signal, maxBytes: 256 * 1024 });
          if (!output || signal.aborted) return { error: "ocr_failed" };
          const lines = new Map();
          for (const row of output.toString("utf8").split("\n").slice(1)) {
            const cols = row.split("\t");
            const confidence = Number(cols[10]);
            const word = cols[11]?.trim();
            if (cols[0] !== "5" || !word || !Number.isFinite(confidence) || confidence < 0 || confidence > 100) continue;
            const line = cols.slice(2, 5).join("/");
            if (!lines.has(line)) lines.set(line, { words: [], confidence: 0 });
            const record = lines.get(line);
            record.words.push(word);
            record.confidence += confidence;
          }
          truncated ||= lines.size > 60;
          for (const [line, { words, confidence }] of [...lines].slice(0, 60)) {
            passages.push({
              label: `${kind === "pdf" ? "Page " + (index + 1) : "Image"} · ${line}`,
              text: words.join(" ").slice(0, 500), confidence: Math.round(confidence / words.length),
            });
          }
        }
        return { passages, truncated, language: lang, source: "tesseract", confidence: "mean-word-score" };
      });
    } catch {
      return { error: "ocr_failed" };
    } finally { busy = false; }
  }
  return { languages, pdf, extract, inputFormats: [...images, ...(pdf ? ["pdf"] : [])],
    acceptsUpload(kind, bytes) {
      switch (kind) {
        case "pdf": return bytes.toString("ascii", 0, 5) === "%PDF-";
        case "png": return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
        case "jpeg": return bytes[0] === 255 && bytes[1] === 216;
        case "webp": return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
        default: return false;
      }
    },
  };
}

export function searchOcr(result, query) {
  const terms = normalizeMemoryText(query).split(/\s+/u).filter(Boolean);
  return { ...result, passages: terms.length ? result.passages.filter(({ text }) => {
    const haystack = normalizeMemoryText(text);
    return terms.every((term) => haystack.includes(term));
  }) : result.passages };
}
