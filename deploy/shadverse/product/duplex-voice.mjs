import { randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { nabegheEndpoint } from "./nabeghe-catalog.mjs";
import { privateText } from "./nabeghe-web-smoke.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const identifier = /^[a-z0-9][a-z0-9_.-]{0,62}\/[a-z0-9][a-z0-9_.-]{0,91}$/iu;
const token = /^[a-zA-Z0-9_.:-]{1,120}$/u;
export const duplexBodyLimit = 520_000;
const audioLimit = 2 * 1024 * 1024;
const sessionLength = 10 * 60_000;
const termsFile = "voice-duplex.json";
const secondsFields = new Set(["duration", "duration_seconds", "duration_sec", "audio_duration_seconds", "audio_seconds", "seconds"]);
const defaultSttQuote = Object.freeze({ transport: "json", secondsField: "duration", language: false });

function validSttQuote(value) {
  return value && Object.keys(value).length === 3 && typeof value.language === "boolean" &&
    (value.transport === "json" ? secondsFields.has(value.secondsField)
      : value.transport === "file" && (value.secondsField === null || secondsFields.has(value.secondsField)));
}

function audioForm(payload, wav) {
  const form = new FormData();
  for (const [field, value] of Object.entries(payload)) form.append(field, String(value));
  form.append("file", new Blob([wav], { type: "audio/wav" }), "turn.wav");
  return form;
}

function sttQuoteRequest(settings, model, wav) {
  const payload = { model };
  if (settings.secondsField) payload[settings.secondsField] = Math.ceil((wav.length - 44) / 32000);
  if (settings.language) payload.language_code = "fa";
  return settings.transport === "file" ? audioForm(payload, wav) : JSON.stringify(payload);
}

async function logQuoteFailure(response, target) {
  if (response.status !== 422) {
    await response.body?.cancel();
    return;
  }
  const fields = new Set([...secondsFields, "body", "query", "form", "file", "model", "language_code", "input", "voice"]);
  const types = new Set(["missing", "value_error.missing", "int_type", "int_parsing", "greater_than",
    "greater_than_equal", "less_than_equal", "extra_forbidden", "invalid_request_error", "validation_error"]);
  let details = [];
  try {
    const data = JSON.parse(await readBytes(response, 8192));
    const error = data?.error;
    const items = Array.isArray(data?.detail) ? data.detail
      : Array.isArray(error?.details) ? error.details : [error];
    details = items.slice(0, 8).filter(Boolean).map(({ loc, param, type, code }) => ({
      fields: (Array.isArray(loc) ? loc : [param]).slice(0, 6).map((field) => fields.has(field) ? field : "<redacted>"),
      type: types.has(type ?? code) ? type ?? code : "<unclassified>",
    }));
  } catch { /* Do not write unstructured provider responses to the journal. */ }
  console.warn("Nabeghe quote validation", JSON.stringify({ target, status: 422, details }));
}

function budgetValue(value, max) {
  return Number.isSafeInteger(value) && value > 0 && value <= max;
}

async function configuration(state) {
  const raw = await privateText(join(state, termsFile), 4096);
  const c = JSON.parse(raw);
  if (c.creatorApproved !== true || c.language !== "fa" ||
      ![c.sttModel, c.ttsModel].every((x) => typeof x === "string" && identifier.test(x)) ||
      typeof c.voice !== "string" || !token.test(c.voice) ||
      typeof c.keyFile !== "string" || !isAbsolute(c.keyFile) ||
      (Object.hasOwn(c, "sttQuote") && !validSttQuote(c.sttQuote)) ||
      !budgetValue(c.maxTotalRial, 1_000_000_000) || !budgetValue(c.maxRequestRial, c.maxTotalRial))
    throw Error("Invalid voice approval.");
  const key = (await privateText(c.keyFile, 1024)).trim();
  if (!/^sk-nabegheapi-[a-zA-Z0-9_-]{8,240}$/u.test(key)) throw Error("Invalid voice credential.");
  return { c, key, raw };
}

function readWav(value) {
  if (typeof value !== "string" || value.length > duplexBodyLimit || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value))
    return null;
  const bytes = Buffer.from(value, "base64");
  if (bytes.length < 44 + 6400 || bytes.length > 44 + 12 * 32_000 || bytes.toString("base64") !== value ||
      bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 16) !== "WAVEfmt " ||
      bytes.toString("ascii", 36, 40) !== "data" || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.readUInt32LE(16) !== 16 || bytes.readUInt32LE(24) !== 16000 ||
      bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 || bytes.readUInt16LE(34) !== 16 ||
      bytes.readUInt32LE(28) !== 32000 || bytes.readUInt16LE(32) !== 2 ||
      bytes.readUInt32LE(40) !== bytes.length - 44 || bytes.length % 2 !== 0) return null;
  return bytes;
}

async function readBytes(response, limit) {
  const buffers = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw Error("Oversized voice response.");
      buffers.push(chunk);
    }
    return Buffer.concat(buffers);
  } catch {
    throw Error("Unreadable voice response.");
  }
}

function mp3(bytes) {
  return bytes.length > 3 && (bytes.toString("ascii", 0, 3) === "ID3" ||
    (bytes[0] === 255 && (bytes[1] & 224) === 224));
}

export async function openDuplexVoice(db, state, request = fetch) {
  const initial = await configuration(state).catch(() => null);
  if (!initial) return null;
  db.exec(`CREATE TABLE IF NOT EXISTS voice_duplex_attempts (
    id TEXT PRIMARY KEY, owner INTEGER NOT NULL, kind TEXT NOT NULL, reserved INTEGER NOT NULL,
    created INTEGER NOT NULL, outcome TEXT NOT NULL
  )`);
  const used = db.prepare("SELECT COALESCE(SUM(reserved),0) AS rials FROM voice_duplex_attempts");
  const seen = db.prepare("SELECT 1 FROM voice_duplex_attempts WHERE id=?");
  const insert = db.prepare("INSERT INTO voice_duplex_attempts VALUES (?,?,?,?,?,'pending')");
  const finish = db.prepare("UPDATE voice_duplex_attempts SET outcome=? WHERE id=?");
  const uncertain = db.prepare("UPDATE voice_duplex_attempts SET outcome='uncertain' WHERE id=? AND outcome='pending'");
  const sessions = new Map(), tickets = new Map();
  let active = false;
  const available = () => used.get().rials < initial.c.maxTotalRial;
  const current = (session) => {
    const started = sessions.get(session);
    if (started && Date.now() - started.started < sessionLength) return started.lease;
    sessions.delete(session);
    tickets.delete(session);
    return null;
  };
  const clean = (text, key, forbidden) => text && !text.includes(key) && !text.includes(forbidden);
  const save = (id, owner, kind, value) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const problem = seen.get(id) ? "duplex_duplicate" : value > initial.c.maxTotalRial - used.get().rials
        ? "duplex_budget" : null;
      if (!problem) insert.run(id, owner, kind, value, Date.now());
      db.exec("COMMIT");
      return problem;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  return {
    available,
    authorize(session) {
      for (const id of sessions.keys()) current(id);
      if (!available() || (sessions.size >= 16 && !sessions.has(session))) return false;
      const lease = randomUUID();
      sessions.set(session, { started: Date.now(), lease });
      tickets.delete(session);
      return lease;
    },
    clear(session, lease) {
      if (lease === undefined || current(session) === lease) {
        sessions.delete(session);
        tickets.delete(session);
      }
    },
    admits(session, lease) { return typeof lease === "string" && current(session) === lease; },
    issue(session, lease, turn) {
      if (current(session) !== lease || !available()) return null;
      const ticket = randomUUID();
      tickets.set(session, { ticket, turn: turn.id, expires: Date.now() + 60_000 });
      return ticket;
    },
    async process({ session, owner, payload, kind, readReply, permitted, signal, forbidden }) {
      const lease = payload?.lease;
      if (typeof lease !== "string" || current(session) !== lease || !available()) return { error: "duplex_unavailable" };
      if (active) return { error: "busy" };
      const isMic = kind === "transcribe";
      const id = isMic ? payload?.id : payload?.ticket;
      if (typeof id !== "string" || !uuid.test(id) || Object.keys(payload).length !== (isMic ? 3 : 2))
        return { error: "invalid" };
      if (seen.get(id)) return { error: "duplex_duplicate" };
      const wav = isMic && readWav(payload.wav);
      const ticket = !isMic && tickets.get(session);
      const reply = ticket && ticket.ticket === id && ticket.expires > Date.now() && readReply(ticket.turn);
      if (isMic ? !wav : !reply) return { error: "invalid" };
      active = true;
      let reserved = false;
      try {
        const { raw, key, c } = await configuration(state);
        if (raw !== initial.raw || !permitted() || signal.aborted) return { error: "duplex_unavailable" };
        const target = isMic ? "transcriptions" : "speech";
        const model = isMic ? c.sttModel : c.ttsModel;
        const text = isMic ? null : Array.from(reply).slice(0, 1200).join("").trim();
        if (!isMic && !clean(text, key, forbidden)) return { error: "invalid" };
        const synth = { model, input: text, voice: c.voice };
        const quoteBody = isMic ? sttQuoteRequest(c.sttQuote ?? defaultSttQuote, model, wav) : JSON.stringify(synth);
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
        const call = (path, body, json) => request(nabegheEndpoint + "/audio/" + path, {
          method: "POST", redirect: "error", signal: deadline, body,
          headers: { Authorization: "Bearer " + key, ...(json && { "Content-Type": "application/json" }) },
        });
        const quote = await call(target + "/quote", quoteBody, typeof quoteBody === "string");
        if (!quote.ok) {
          await logQuoteFailure(quote, target);
          return { error: "duplex_quote" };
        }
        const { estimated_rial: estimated, ok } = JSON.parse(await readBytes(quote, 8192));
        if (ok !== true || !budgetValue(estimated, c.maxRequestRial)) return { error: "duplex_quote" };
        if (!permitted() || deadline.aborted || current(session) !== lease) return { error: "duplex_unavailable" };
        const problem = save(id, owner, kind, estimated);
        if (problem) return { error: problem };
        reserved = true;
        if (!isMic) tickets.delete(session);
        const form = isMic ? audioForm({ model, language_code: "fa" }, wav) : null;
        const result = await call(target, form ?? JSON.stringify(synth), !form);
        if (!result.ok) {
          await result.body?.cancel();
          return { error: "duplex_provider" };
        }
        if (!isMic && !/^audio\/mpeg(?:\s*;|$)/iu.test(result.headers.get("content-type") ?? "")) {
          await result.body?.cancel();
          return { error: "duplex_provider" };
        }
        const bytes = await readBytes(result, isMic ? 64 * 1024 : audioLimit);
        if (!permitted() || deadline.aborted || current(session) !== lease) return { error: "duplex_unavailable" };
        if (isMic) {
          const value = JSON.parse(bytes)?.text;
          const transcript = typeof value === "string" ? value.trim().slice(0, 4000) : "";
          if (transcript && !clean(transcript, key, forbidden)) return { error: "duplex_provider" };
          finish.run("response_received", id);
          return { transcript };
        }
        if (!mp3(bytes)) return { error: "duplex_provider" };
        finish.run("response_received", id);
        return { bytes };
      } catch {
        return { error: "duplex_provider" };
      } finally {
        if (reserved) uncertain.run(id);
        active = false;
      }
    },
  };
}
