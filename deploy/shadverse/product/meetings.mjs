import { randomUUID } from "node:crypto";
import { renderReport } from "./document-report.mjs";

const modes = ["observer", "participant", "advisor", "moderator"];
const kinds = ["transcript", "summary", "decision", "action"];
const transitions = { start: "ready", pause: "open", resume: "paused" };
const nextState = { start: "open", pause: "paused", resume: "open", stop: "closed" };
const missing = { status: 404, error: "meeting_missing" };
const invalid = { status: 400, error: "meeting_invalid" };
const conflict = { status: 409, error: "meeting_state" };
const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max &&
    !/[\x00-\x1f\x7f]/u.test(value) ? value.trim() : null;

export function openMeetings(db, actions, processor) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project TEXT NOT NULL REFERENCES workspace_projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL, mode TEXT NOT NULL, participants INTEGER NOT NULL, state TEXT NOT NULL,
      created INTEGER NOT NULL, expires INTEGER NOT NULL, consent INTEGER
    );
    CREATE INDEX IF NOT EXISTS meetings_owner ON meetings(owner, created);
    CREATE INDEX IF NOT EXISTS meetings_expiry ON meetings(expires);
    CREATE TABLE IF NOT EXISTS meeting_entries (
      id TEXT PRIMARY KEY, meeting TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, elapsed INTEGER,
      speaker INTEGER, uncertain INTEGER, assigned TEXT, due TEXT, promoted INTEGER NOT NULL DEFAULT 0,
      UNIQUE(meeting,seq)
    );
  `);
  if (!db.prepare("PRAGMA table_info(meetings)").all().some(({ name }) => name === "withdrawn"))
    db.exec("ALTER TABLE meetings ADD COLUMN withdrawn INTEGER");
  const withdraw = db.prepare("UPDATE meetings SET state='closed',withdrawn=? WHERE id=?");
  const purge = db.prepare("DELETE FROM meetings WHERE expires<=?");
  const get = db.prepare(`SELECT id,project,title,mode,participants,state,created,expires,consent,withdrawn
    FROM meetings WHERE id=? AND owner=? AND expires>? AND EXISTS (
      SELECT 1 FROM workspace_projects p WHERE p.id=meetings.project AND p.owner=meetings.owner
    )`);
  const list = db.prepare(`SELECT id,project,title,mode,participants,state,created,expires,consent,withdrawn
    FROM meetings WHERE owner=? AND expires>? ORDER BY created DESC,id`);
  const create = db.prepare(`INSERT INTO meetings (id,owner,project,title,mode,participants,state,created,expires)
    SELECT ?,?,?,?,?,?,'ready',?,? WHERE (SELECT count(*) FROM meetings WHERE owner=?)<12`);
  const entries = db.prepare(`SELECT id,seq,kind,text,elapsed,speaker,uncertain,assigned,due,promoted
    FROM meeting_entries WHERE meeting=? ORDER BY seq`);
  const latest = db.prepare("SELECT max(seq) AS seq,max(elapsed) AS elapsed FROM meeting_entries WHERE meeting=?");
  const append = db.prepare(`INSERT INTO meeting_entries (id,meeting,seq,kind,text,elapsed,speaker,uncertain,assigned,due)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const advance = db.prepare("UPDATE meetings SET state=?,consent=COALESCE(consent,?) WHERE id=?");
  const remove = db.prepare("DELETE FROM meetings WHERE id=? AND owner=?");
  const claim = db.prepare("UPDATE meeting_entries SET promoted=1 WHERE id=? AND meeting=? AND kind='action' AND promoted=0 RETURNING text");
  const formats = ["pdf", "docx"].filter((format) => processor?.write.includes(format));

  function view(owner, id) {
    if (!id) return { status: 200, meetings: list.all(owner, Date.now()), modes, formats };
    const meeting = get.get(id, owner, Date.now());
    return meeting ? { status: 200, meeting, entries: entries.all(id), formats } : missing;
  }

  return {
    purge() { purge.run(Date.now()); },
    authorization(owner, id) { return get.get(id, owner, Date.now()); },
    view,
    async export(owner, id, format, rtl, signal) {
      if (!id) return invalid;
      const item = view(owner, id);
      if (!item.meeting) return item;
      if (item.meeting.state !== "closed") return conflict;
      if (format === "json") return { status: 200, meeting: item.meeting, entries: item.entries, provenance: "manual" };
      if (!formats.includes(format)) return { status: 503, error: "meeting_export_unavailable" };
      const labels = rtl
        ? { summary: "خلاصه", decision: "مصوبه", action: "اقدام" }
        : { summary: "Summary", decision: "Decision", action: "Action" };
      const lines = [rtl ? "صورت‌جلسه با ورود دستی" : "Minutes from manual entries"];
      for (const entry of item.entries) {
        if (entry.kind === "transcript") continue;
        const metadata = [entry.assigned, entry.due].filter(Boolean).join(" · ");
        lines.push(`${labels[entry.kind]} · ${entry.text}${metadata ? " · " + metadata : ""}`);
      }
      const result = await renderReport(processor, format, item.meeting.title, lines, rtl, [], signal);
      if (!get.get(id, owner, Date.now())) return missing;
      return result.bytes ? { status: 200, bytes: result.bytes } :
        { status: 503, error: "meeting_export_unavailable" };
    },
    change(owner, body) {
      const operation = body?.operation;
      const now = Date.now();
      if (operation === "create") {
        const title = text(body.title, 120);
        if (!title || !modes.includes(body.mode) || ![7, 30, 90].includes(body.retention) ||
            !Number.isInteger(body.participants) || body.participants < 1 || body.participants > 30 ||
            typeof body.project !== "string" || Object.keys(body).length !== 6) return invalid;
        if (actions.listTasks(owner, body.project).error) return missing;
        const id = randomUUID();
        purge.run(now);
        if (!create.run(id, owner, body.project, title, body.mode, body.participants, now,
          now + body.retention * 86_400_000, owner).changes) return conflict;
        return view(owner, id);
      }
      if (typeof body?.id !== "string") return invalid;
      const meeting = get.get(body.id, owner, now);
      if (!meeting) return missing;
      if (operation === "append") {
        const value = text(body.text, body.kind === "transcript" ? 1000 : 200);
        if (!value || !kinds.includes(body.kind) ||
            Object.keys(body).some((key) => !["operation", "id", "kind", "text",
              ...(body.kind === "transcript" ? ["elapsed", "speaker", "uncertain"] :
                body.kind === "action" ? ["assigned", "due"] : [])].includes(key))) return invalid;
        if (meeting.state !== "open" || !meeting.consent) return conflict;
        const previous = latest.get(body.id);
        if ((previous.seq ?? 0) >= 500) return conflict;
        let elapsed = null, speaker = null, uncertain = null, assigned = null, due = null;
        if (body.kind === "transcript") {
          ({ elapsed, speaker, uncertain } = body);
          if (!Number.isInteger(elapsed) || elapsed < (previous.elapsed ?? 0) || elapsed > 8 * 3600_000 ||
              !Number.isInteger(speaker) || speaker < 1 || speaker > meeting.participants ||
              typeof uncertain !== "boolean") return invalid;
        } else if (body.kind === "action") {
          assigned = body.assigned ? text(body.assigned, 80) : null;
          due = body.due || null;
          if (body.assigned && !assigned) return invalid;
          if (due && (typeof due !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(due) ||
              !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) return invalid;
        }
        append.run(randomUUID(), body.id, (previous.seq ?? 0) + 1, body.kind, value,
          elapsed, speaker, uncertain === null ? null : Number(uncertain), assigned, due);
        return view(owner, body.id);
      }
      if (operation === "approve_task") {
        if (typeof body.entry !== "string" || Object.keys(body).length !== 3) return invalid;
        if (meeting.state !== "closed") return conflict;
        db.exec("BEGIN IMMEDIATE");
        try {
          const item = claim.get(body.entry, body.id);
          const result = item && actions.execute(owner, {
            action: "task.create", input: { projectId: meeting.project, title: item.text },
          });
          if (!result || result.error) {
            db.exec("ROLLBACK");
            return !item ? conflict : { status: 409, error: result.error };
          }
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        return view(owner, body.id);
      }
      if (operation === "start" ? body.consent !== true || Object.keys(body).length !== 3 : Object.keys(body).length !== 2)
        return invalid;
      if (operation === "delete") {
        remove.run(body.id, owner);
        return view(owner);
      }
      if (operation === "withdraw") {
        if (!["open", "paused"].includes(meeting.state)) return conflict;
        withdraw.run(now, body.id);
        return view(owner, body.id);
      }
      if (!Object.hasOwn(nextState, operation)) return invalid;
      if (operation === "stop" ? !["open", "paused"].includes(meeting.state) : transitions[operation] !== meeting.state)
        return conflict;
      advance.run(nextState[operation], operation === "start" ? now : null, body.id);
      return view(owner, body.id);
    },
  };
}
