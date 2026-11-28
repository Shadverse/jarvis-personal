import { randomUUID } from "node:crypto";

const chunkBytes = 256 * 1024;
const takeBytes = 8 * 1024 * 1024;
const ownerBytes = 32 * 1024 * 1024;
const maxDurationMs = 15 * 60_000;
const maxChunks = 512;
const leaseMs = 30_000;
const mime = "audio/webm;codecs=opus";
const ebml = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
export const meetingAudioBodyLimit = Math.ceil(chunkBytes / 3) * 4 + 1024;
const invalid = { status: 400, error: "meeting_audio_invalid" };
const missing = { status: 404, error: "meeting_audio_missing" };
const conflict = { status: 409, error: "meeting_audio_state" };
const limit = { status: 409, error: "meeting_audio_limit" };

export function openMeetingAudio(db, meetings) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meeting_audio (
      id TEXT PRIMARY KEY, meeting TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      session TEXT, state TEXT NOT NULL, consent INTEGER NOT NULL, deadline INTEGER NOT NULL,
      lease INTEGER NOT NULL, chunks INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0,
      elapsed INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS meeting_audio_meeting ON meeting_audio(meeting,consent);
    CREATE TABLE IF NOT EXISTS meeting_audio_chunks (
      take TEXT NOT NULL REFERENCES meeting_audio(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL, elapsed INTEGER NOT NULL, received INTEGER NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY(take,seq)
    );
    UPDATE meeting_audio SET state='interrupted',session=NULL WHERE session IS NOT NULL;
  `);
  const owned = db.prepare(`
    SELECT a.* FROM meeting_audio a JOIN meetings m ON m.id=a.meeting
    WHERE a.id=? AND m.owner=? AND m.expires>?
  `);
  const list = db.prepare(`SELECT id,state,consent,chunks,bytes,elapsed FROM meeting_audio
    WHERE meeting=? ORDER BY consent DESC,id`);
  const interrupt = db.prepare("UPDATE meeting_audio SET state='interrupted',session=NULL WHERE session IS NOT NULL");
  const stale = db.prepare(`
    UPDATE meeting_audio SET state='interrupted',session=NULL
    WHERE session IS NOT NULL AND (lease<=? OR deadline<=? OR
      NOT EXISTS (SELECT 1 FROM sessions WHERE id=meeting_audio.session AND expires>?) OR
      NOT EXISTS (SELECT 1 FROM meetings WHERE id=meeting_audio.meeting AND state='open' AND consent IS NOT NULL))
  `);
  const counts = db.prepare(`SELECT count(*) AS n,coalesce(sum(a.bytes),0) AS bytes,
    count(a.session) AS active,coalesce(sum(a.meeting=?),0) AS takes
    FROM meeting_audio a JOIN meetings m ON m.id=a.meeting WHERE m.owner=?`);
  const create = db.prepare("INSERT INTO meeting_audio (id,meeting,session,state,consent,deadline,lease) VALUES (?,?,?,'recording',?,?,?)");
  const transition = db.prepare("UPDATE meeting_audio SET state=?,session=?,lease=? WHERE id=?");
  const touch = db.prepare("UPDATE meeting_audio SET lease=? WHERE id=?");
  const write = db.prepare("INSERT INTO meeting_audio_chunks VALUES (?,?,?,?,?)");
  const increment = db.prepare("UPDATE meeting_audio SET chunks=chunks+1,bytes=bytes+?,elapsed=?,lease=? WHERE id=?");
  const remove = db.prepare("DELETE FROM meeting_audio WHERE id=?");
  const chunks = db.prepare("SELECT data FROM meeting_audio_chunks WHERE take=? ORDER BY seq");
  const timeline = db.prepare("SELECT seq,elapsed,received,length(data) AS bytes FROM meeting_audio_chunks WHERE take=? ORDER BY seq");

  function expire(now = Date.now()) {
    stale.run(now, now, now);
  }
  function view(session, id) {
    if (typeof id !== "string" || !meetings.authorization(session.userId, id)) return missing;
    expire();
    return { status: 200, recordings: list.all(id), mime, chunkBytes, maxDurationMs };
  }
  return {
    expire,
    interruptAll() { interrupt.run(); },
    view,
    read(session, id, manifest) {
      expire();
      const row = owned.get(id, session.userId, Date.now());
      if (!row || row.session || !row.chunks) return missing;
      return manifest
        ? { status: 200, meeting: row.meeting, mime, state: row.state, consent: row.consent, chunks: timeline.all(id) }
        : { status: 200, bytes: Buffer.concat(chunks.all(id).map(({ data }) => data)) };
    },
    change(session, body, maxOwnerBytes = ownerBytes) {
      const operation = body?.operation;
      if (!body || typeof body.id !== "string") return invalid;
      const now = Date.now();
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = change(session, body, operation, now, maxOwnerBytes);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };

  function change(session, body, operation, now, maxOwnerBytes) {
    expire(now);
    if (operation === "start") {
      if (body.consent !== true || body.mime !== mime || Object.keys(body).length !== 4)
        return invalid;
      const meeting = meetings.authorization(session.userId, body.id);
      if (!meeting) return missing;
      if (meeting.state !== "open" || !meeting.consent) return conflict;
      const caps = counts.get(body.id, session.userId);
      if (caps.active || caps.n >= 18 || caps.takes >= 4 || caps.bytes >= maxOwnerBytes) return limit;
      const id = randomUUID();
      create.run(id, body.id, session.id, now, now + maxDurationMs, now + leaseMs);
      return { status: 201, id, maxDurationMs, chunkBytes };
    }

    const row = owned.get(body.id, session.userId, now);
    if (!row) return missing;
    if (operation !== "chunk" && Object.keys(body).length !== 2) return invalid;
    if (operation === "delete" && !row.session) {
      remove.run(row.id);
      return view(session, row.meeting);
    }
    if (row.session !== session.id) return conflict;
    if (operation === "interrupt") {
      transition.run("interrupted", null, now, row.id);
      return view(session, row.meeting);
    }
    if (operation === "cancel") {
      remove.run(row.id);
      return view(session, row.meeting);
    }
    const meeting = meetings.authorization(session.userId, row.meeting);
    if (meeting?.state !== "open" || !meeting.consent) return conflict;
    if (operation === "pulse") {
      touch.run(now + leaseMs, row.id);
      return { status: 200 };
    }
    if (operation === "stop" || (operation === "pause" && row.state === "recording") ||
        (operation === "resume" && row.state === "paused")) {
      const state = { stop: "stopped", pause: "paused", resume: "recording" }[operation];
      transition.run(state, operation === "stop" ? null : session.id, now + leaseMs, row.id);
      return view(session, row.meeting);
    }
    if (operation !== "chunk") return invalid;
    if (row.state !== "recording" || body.seq !== row.chunks) return conflict;
    if (Object.keys(body).length !== 5 || !Number.isSafeInteger(body.elapsed) ||
        body.elapsed < row.elapsed || body.elapsed > maxDurationMs ||
        typeof body.data !== "string" || body.data.length > meetingAudioBodyLimit) return invalid;
    const data = Buffer.from(body.data, "base64");
    if (!data.length || data.length > chunkBytes || data.toString("base64") !== body.data ||
        (row.chunks === 0 && !data.subarray(0, 4).equals(ebml))) return invalid;
    if (row.chunks >= maxChunks || row.bytes + data.length > takeBytes ||
        counts.get(row.meeting, session.userId).bytes + data.length > maxOwnerBytes) return limit;
    write.run(row.id, row.chunks, body.elapsed, now, data);
    increment.run(data.length, body.elapsed, now + leaseMs, row.id);
    return { status: 200, seq: body.seq };
  }
}
