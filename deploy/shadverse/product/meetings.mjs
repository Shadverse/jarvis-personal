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
    CREATE TABLE IF NOT EXISTS meeting_entry_sources (
      entry TEXT NOT NULL REFERENCES meeting_entries(id) ON DELETE CASCADE,
      source TEXT NOT NULL REFERENCES meeting_entries(id) ON DELETE CASCADE,
      PRIMARY KEY(entry,source)
    );
  `);
  const fields = db.prepare("PRAGMA table_info(meeting_entries)").all().map(({ name }) => name);
  if (!fields.includes("revision")) db.exec("ALTER TABLE meeting_entries ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
  if (!fields.includes("stale")) db.exec("ALTER TABLE meeting_entries ADD COLUMN stale INTEGER NOT NULL DEFAULT 0");
  if (!fields.includes("linked")) db.exec("ALTER TABLE meeting_entries ADD COLUMN linked INTEGER");
  if (!fields.includes("task")) db.exec("ALTER TABLE meeting_entries ADD COLUMN task TEXT REFERENCES project_tasks(id) ON DELETE SET NULL");
  if (!db.prepare("PRAGMA table_info(meetings)").all().some(({ name }) => name === "withdrawn"))
    db.exec("ALTER TABLE meetings ADD COLUMN withdrawn INTEGER");
  const withdraw = db.prepare("UPDATE meetings SET state='closed',withdrawn=? WHERE id=?");
  const purge = db.prepare("DELETE FROM meetings WHERE expires<=?");
  const get = db.prepare(`SELECT id,project,title,mode,participants,state,created,expires,consent,withdrawn
    FROM meetings WHERE id=? AND owner=? AND expires>? AND EXISTS (
      SELECT 1 FROM workspace_projects p WHERE p.id=meetings.project AND p.owner=meetings.owner
    )`);
  const list = db.prepare(`SELECT id,project,title,mode,participants,state,created,expires,consent,withdrawn
    FROM meetings m WHERE owner=? AND expires>? AND (? IS NULL OR project=?) AND
      (?='' OR instr(lower(title),lower(?))>0 OR EXISTS (
        SELECT 1 FROM meeting_entries e WHERE e.meeting=m.id AND instr(lower(e.text),lower(?))>0
      ))
    ORDER BY created DESC,id`);
  const create = db.prepare(`INSERT INTO meetings (id,owner,project,title,mode,participants,state,created,expires)
    SELECT ?,?,?,?,?,?,'ready',?,? WHERE (SELECT count(*) FROM meetings WHERE owner=?)<12`);
  const entries = db.prepare(`SELECT e.id,e.seq,e.kind,e.text,e.elapsed,e.speaker,e.uncertain,e.assigned,e.due,
      e.promoted,e.linked,e.task,e.revision,e.stale, (SELECT json_group_array(s.source) FROM meeting_entry_sources s WHERE s.entry=e.id) AS sources
    FROM meeting_entries e WHERE e.meeting=? ORDER BY e.seq`);
  const source = db.prepare("SELECT seq FROM meeting_entries WHERE id=? AND meeting=? AND kind='transcript'");
  const linkSource = db.prepare("INSERT INTO meeting_entry_sources VALUES (?,?)");
  const markKnowledge = db.prepare("UPDATE meeting_entries SET linked=? WHERE id=? AND meeting=? AND kind IN ('summary','decision') AND stale=0");
  const knowledge = db.prepare(`SELECT 'meeting:' || e.id AS id, e.linked AS updated, 'knowledge' AS kind,
      substr(m.title || ' · ' || e.text,1,500) AS text, 1 AS contextAllowed
    FROM meeting_entries e JOIN meetings m ON m.id=e.meeting
    WHERE m.owner=? AND m.project=? AND m.state='closed' AND m.expires>? AND m.withdrawn IS NULL AND e.linked IS NOT NULL
    ORDER BY e.linked DESC, e.id LIMIT 100`);
  const taskLink = db.prepare("UPDATE meeting_entries SET task=? WHERE id=? AND meeting=?");
  const promotedTask = db.prepare("SELECT task FROM meeting_entries WHERE id=? AND meeting=? AND promoted=1 AND stale=0");
  const latest = db.prepare("SELECT max(seq) AS seq,max(elapsed) AS elapsed FROM meeting_entries WHERE meeting=?");
  const append = db.prepare(`INSERT INTO meeting_entries (id,meeting,seq,kind,text,elapsed,speaker,uncertain,assigned,due)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const advance = db.prepare("UPDATE meetings SET state=?,consent=COALESCE(consent,?) WHERE id=?");
  const remove = db.prepare("DELETE FROM meetings WHERE id=? AND owner=?");
  const claim = db.prepare("UPDATE meeting_entries SET promoted=1 WHERE id=? AND meeting=? AND kind='action' AND promoted=0 AND stale=0 RETURNING text");
  const correct = db.prepare(`UPDATE meeting_entries SET text=?,speaker=?,uncertain=?,revision=revision+1
    WHERE id=? AND meeting=? AND kind='transcript' AND revision=?`);
  const invalidate = db.prepare(`UPDATE meeting_entries SET linked=NULL,stale=1,revision=revision+1 WHERE meeting=? AND id IN (
    SELECT entry FROM meeting_entry_sources WHERE source=?)`);
  const reviewSources = db.prepare(`UPDATE meeting_entries SET stale=0,revision=revision+1
    WHERE id=? AND meeting=? AND stale=1 AND revision=?`);
  const formats = ["txt", ...["pdf", "docx"].filter((format) => processor?.write.includes(format))];

  function view(owner, id, query = "", project = null) {
    if (!id) {
      if (typeof query !== "string" || query.length > 120) return invalid;
      if (project && actions.listTasks(owner, project).error) return missing;
      const term = query.trim();
      return { status: 200, meetings: list.all(owner, Date.now(), project, project, term, term, term), modes, formats };
    }
    const meeting = get.get(id, owner, Date.now());
    return meeting ? { status: 200, meeting, entries: entries.all(id).map(({ sources, ...row }) => ({ ...row, sources: JSON.parse(sources) })), formats } : missing;
  }

  return {
    purge() { purge.run(Date.now()); },
    authorization(owner, id) { return get.get(id, owner, Date.now()); },
    view,
    context(owner, project) {
      return project ? knowledge.all(owner, project, Date.now()) : [];
    },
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
      const segments = new Map(item.entries.filter(({ kind }) => kind === "transcript").map((entry) => [entry.id, entry]));
      for (const entry of item.entries) {
        if (entry.kind === "transcript") continue;
        const metadata = [entry.assigned, entry.due].filter(Boolean).join(" · ");
        const citations = entry.sources.map((id) => segments.get(id)).filter(Boolean)
          .map(({ seq, elapsed }) => `#${seq} @ ${elapsed / 1000}s`);
        const review = entry.stale ? (rtl ? " · نیازمند بازبینی" : " · Needs source review") : "";
        lines.push(`${labels[entry.kind]}${review} · ${entry.text}${metadata ? " · " + metadata : ""}${citations.length ? " · " + citations.join(", ") : ""}`);
      }
      if (format === "txt") return {
        status: 200, bytes: Buffer.from([item.meeting.title, "", ...lines, ""].join("\n"), "utf8"),
      };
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
                body.kind === "action" ? ["assigned", "due", "sources"] : ["sources"])].includes(key))) return invalid;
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
        const sources = body.sources ?? [];
        if (!Array.isArray(sources) || sources.length > 8 || new Set(sources).size !== sources.length ||
            sources.some((id) => typeof id !== "string" || !source.get(id, body.id))) return invalid;
        const entry = randomUUID();
        db.exec("BEGIN IMMEDIATE");
        try {
          append.run(entry, body.id, (previous.seq ?? 0) + 1, body.kind, value,
            elapsed, speaker, uncertain === null ? null : Number(uncertain), assigned, due);
          for (const id of sources) linkSource.run(entry, id);
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        return view(owner, body.id);
      }
      if (operation === "correct_transcript" || operation === "review_sources") {
        if (typeof body.entry !== "string" || !Number.isSafeInteger(body.revision) || body.revision < 1) return invalid;
        if (!meeting.consent || meeting.withdrawn) return conflict;
        if (operation === "review_sources") {
          if (Object.keys(body).length !== 4) return invalid;
          return reviewSources.run(body.entry, body.id, body.revision).changes ? view(owner, body.id) : conflict;
        }
        const value = text(body.text, 1000);
        if (Object.keys(body).length !== 7 || !value || typeof body.uncertain !== "boolean" ||
            !Number.isInteger(body.speaker) || body.speaker < 1 || body.speaker > meeting.participants) return invalid;
        db.exec("BEGIN IMMEDIATE");
        try {
          const changed = correct.run(value, body.speaker, Number(body.uncertain), body.entry, body.id, body.revision).changes;
          if (changed) invalidate.run(body.id, body.entry);
          db.exec("COMMIT");
          if (!changed) return conflict;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        return view(owner, body.id);
      }
      if (operation === "knowledge_link") {
        if (typeof body.entry !== "string" || typeof body.linked !== "boolean" || Object.keys(body).length !== 4)
          return invalid;
        if (meeting.state !== "closed" || meeting.withdrawn) return conflict;
        if (!markKnowledge.run(body.linked ? now : null, body.entry, body.id).changes) return missing;
        return view(owner, body.id);
      }
      if (operation === "approve_reminder") {
        if (typeof body.entry !== "string" || !Number.isSafeInteger(body.due) || Object.keys(body).length !== 4)
          return invalid;
        const task = promotedTask.get(body.entry, body.id)?.task;
        if (!task || !meeting.consent || meeting.withdrawn || meeting.state !== "closed") return conflict;
        const result = actions.execute(owner, {
          action: "task.setReminder", input: { projectId: meeting.project, taskId: task, due: body.due },
        });
        return result.error ? { status: 400, error: result.error } : view(owner, body.id);
      }
      if (operation === "approve_task") {
        if (typeof body.entry !== "string" || Object.keys(body).length !== 3) return invalid;
        if (!meeting.consent || meeting.withdrawn || meeting.state !== "closed") return conflict;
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
          taskLink.run(result.createdTaskId, body.entry, body.id);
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
