import { createHash, randomUUID } from "node:crypto";
import { validConversationId } from "./conversations.mjs";

const permissions = ["workspace.read_owned"];
const constraints = ["local_read_only", "no_network", "no_tools", "no_spend"];
const recipes = {
  style: {
    kinds: ["note", "feedback"],
    purpose: ["مرور شیوهٔ کاری ثبت‌شده", "Review recorded working style"],
    instructions: ["ترجیحات و اصلاحات انتخاب‌شده را هنگام آماده‌کردن کار مرور کنید.",
      "Review the selected preferences and corrections when preparing work."],
  },
  project: {
    kinds: ["task", "workflow", "conversation", "feedback"],
    purpose: ["مرور سابقهٔ انجام کار در پروژه", "Review recorded project work"],
    instructions: ["کارهای انجام‌شده و گردش‌کارهای ثبت‌شده را مرور کنید؛ از این شواهد برای برنامه‌ریزی کار بعدی استفاده کنید.",
      "Review completed tasks and recorded workflow runs before planning the next piece of work."],
  },
  conversation: {
    kinds: ["conversation", "note", "feedback"],
    purpose: ["مرور پرسش‌ها و یادداشت‌های انتخاب‌شده", "Review selected questions and notes"],
    instructions: ["خواسته‌ها و اصلاحات ثبت‌شده را مرور کنید و موارد تأییدنشده را جدا نگه دارید.",
      "Review the recorded requests and corrections and keep unconfirmed items separate."],
  },
};
const recipeView = (id, recipe) => ({
  id, purpose: recipe.purpose, instructions: recipe.instructions, kinds: recipe.kinds, permissions, constraints,
});
const invalid = { status: 400, error: "skill_invalid" };
const stale = { status: 409, error: "skill_evidence_stale" };
const conflict = { status: 409, error: "skill_version_conflict" };
const fields = (body, ...keys) => Object.keys(body).length === keys.length &&
  keys.every((key) => Object.hasOwn(body, key));
const digest = (row) => createHash("sha256").update(JSON.stringify(row)).digest("hex");

export function openPersonalSkills(db) {
  // These tables are additive and do not participate in the upstream Gateway skill loader.
  db.exec(`
    CREATE TABLE IF NOT EXISTS personal_skills (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, latest INTEGER NOT NULL, approved INTEGER,
      PRIMARY KEY(owner,id)
    );
    CREATE TABLE IF NOT EXISTS personal_skill_versions (
      owner INTEGER NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
      recipe TEXT NOT NULL, manifest TEXT NOT NULL, title TEXT NOT NULL, evidence TEXT NOT NULL,
      created INTEGER NOT NULL, change_kind TEXT NOT NULL, restored_from INTEGER,
      runs INTEGER NOT NULL DEFAULT 0, last_run INTEGER,
      PRIMARY KEY(owner,id,version),
      FOREIGN KEY(owner,id) REFERENCES personal_skills(owner,id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS personal_skill_feedback (
      owner INTEGER NOT NULL, skill TEXT NOT NULL, version INTEGER NOT NULL,
      id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, recorded INTEGER NOT NULL,
      PRIMARY KEY(owner,skill,version),
      FOREIGN KEY(owner,skill,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
  `);
  const sourceQueries = {
    feedback: "SELECT id,text,recorded FROM personal_skill_feedback WHERE owner=?",
    note: "SELECT id, text, updated AS recorded FROM personal_notes WHERE owner=? AND context_allowed=1",
    conversation: "SELECT CAST(id AS TEXT) AS id,message AS text,created AS recorded FROM conversation_turns WHERE owner=?",
    task: `SELECT t.id, p.name || ' · ' || t.title AS text,t.completed AS recorded
      FROM project_tasks t JOIN workspace_projects p ON p.id=t.project_id WHERE p.owner=? AND t.completed IS NOT NULL`,
    workflow: `SELECT w.id, p.name || ' · ' || w.cadence AS text,w.last_run AS recorded
      FROM workspace_workflows w JOIN workspace_projects p ON p.id=w.project AND p.owner=w.owner
      WHERE w.owner=? AND w.last_run IS NOT NULL AND w.last_result IS NOT NULL`,
  };
  const searchableText = { feedback: "text", note: "text", conversation: "message", task: "p.name || ' · ' || t.title",
    workflow: "p.name || ' · ' || w.cadence" };
  const targetedId = { feedback: "id", note: "id", conversation: "conversation_turns.id", task: "t.id", workflow: "w.id" };
  const sources = Object.fromEntries(Object.entries(sourceQueries).map(([kind, sql]) => [kind, {
    recent: db.prepare(sql + " AND instr(lower(" + searchableText[kind] + "),lower(?))>0 ORDER BY recorded DESC,1 DESC LIMIT 12"),
    one: db.prepare(sql + " AND " + targetedId[kind] + "=?"),
  }]));
  const find = db.prepare("SELECT * FROM personal_skills WHERE owner=? AND id=?");
  const versions = db.prepare(`SELECT v.*,f.text AS feedback
    FROM personal_skill_versions v LEFT JOIN personal_skill_feedback f
      ON f.owner=v.owner AND f.skill=v.id AND f.version=v.version
    WHERE v.owner=? AND v.id=? ORDER BY v.version DESC`);
  const version = db.prepare("SELECT * FROM personal_skill_versions WHERE owner=? AND id=? AND version=?");
  const all = db.prepare(`SELECT s.id,s.latest,s.approved,v.title,v.recipe,v.created,v.runs,v.last_run AS lastRun
    FROM personal_skills s JOIN personal_skill_versions v
      ON v.owner=s.owner AND v.id=s.id AND v.version=s.latest
    WHERE s.owner=? ORDER BY v.created DESC,s.id`);
  const add = db.prepare("INSERT INTO personal_skills(owner,id,latest) VALUES (?,?,1)");
  const count = db.prepare("SELECT COUNT(*) AS n FROM personal_skills WHERE owner=?");
  const save = db.prepare(`INSERT INTO personal_skill_versions
    (owner,id,version,recipe,manifest,title,evidence,created,change_kind,restored_from) VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const advance = db.prepare("UPDATE personal_skills SET latest=?,approved=NULL WHERE owner=? AND id=?");
  const setApproved = db.prepare("UPDATE personal_skills SET approved=? WHERE owner=? AND id=?");
  const run = db.prepare(`UPDATE personal_skill_versions SET runs=runs+1,last_run=?
    WHERE owner=? AND id=? AND version=?`);

  const saveFeedback = db.prepare(`INSERT INTO personal_skill_feedback VALUES(?,?,?,?,?,?)
    ON CONFLICT(owner,skill,version) DO UPDATE SET text=excluded.text,recorded=MAX(recorded+1,excluded.recorded)`);
  const removeFeedback = db.prepare("DELETE FROM personal_skill_feedback WHERE owner=? AND skill=? AND version=?");

  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function resolveEvidence(owner, refs, recipe, pinned = false) {
    if (!Array.isArray(refs) || !refs.length || refs.length > 8) return null;
    const seen = new Set();
    const evidence = [];
    for (const ref of refs) {
      if (!ref || typeof ref !== "object" || !recipe.kinds.includes(ref.kind) ||
          !(ref.kind === "conversation" ? typeof ref.id === "string" && /^[1-9]\d{0,15}$/u.test(ref.id) &&
            Number.isSafeInteger(Number(ref.id)) : validConversationId(ref.id))) return null;
      const key = ref.kind + "/" + ref.id;
      const row = sources[ref.kind].one.get(owner, ref.kind === "conversation" ? Number(ref.id) : ref.id);
      if (!row || seen.has(key)) return null;
      seen.add(key);
      const pin = digest(row);
      if ((pinned && pin !== ref.digest) || (!pinned && pin !== ref.revision)) return null;
      evidence.push({ kind: ref.kind, id: ref.id, recorded: row.recorded, digest: pin, text: row.text });
    }
    return evidence;
  }
  function publicVersion(row) {
    const evidence = JSON.parse(row.evidence).map(({ kind, id, recorded }) => ({ kind, id, recorded }));
    return {
      version: row.version, title: row.title, ...JSON.parse(row.manifest),
      evidence, confidence: evidence.length >= 2 ? "multiple_sources" : "single_source",
      created: row.created, change: row.change_kind, restoredFrom: row.restored_from,
      runs: row.runs, lastRun: row.last_run, feedback: row.feedback ?? "",
    };
  }
  const missing = { status: 404, error: "skill_missing" };
  function detail(owner, id) {
    if (!validConversationId(id)) return invalid;
    const skill = find.get(owner, id);
    if (!skill) return missing;
    const history = versions.all(owner, id);
    const current = history[0];
    const evidence = resolveEvidence(owner, JSON.parse(current.evidence), JSON.parse(current.manifest), true);
    return { status: 200, skill: { id, latest: skill.latest, approved: skill.approved, versions: history.map(publicVersion),
      preview: evidence?.map(({ kind, text }) => ({ kind, text: text.slice(0, 180) })) ?? null } };
  }
  return {
    list(owner) {
      return { skills: all.all(owner), recipes: Object.entries(recipes).map(([id, recipe]) => recipeView(id, recipe)) };
    },
    detail,
    export(owner, id) {
      if (!validConversationId(id)) return invalid;
      const skill = find.get(owner, id);
      if (!skill) return missing;
      const head = version.get(owner, id, skill.latest);
      return { status: 200, format: "jarvis-personal-skill", schema: 1, title: head.title, recipe: head.recipe };
    },
    change(owner, body, paused) {
      if (!body || typeof body !== "object" || Array.isArray(body)) return invalid;
      const { operation, id, expected } = body;
      if (operation === "discover") {
        const query = body.query ?? "";
        if (!(fields(body, "operation") || fields(body, "operation", "query")) ||
            typeof query !== "string" || query.length > 120) return invalid;
        return { status: 200, evidence: Object.entries(sources).flatMap(([kind, source]) =>
          source.recent.all(owner, query.trim()).map((row) => ({
            kind, id: row.id, recorded: row.recorded, revision: digest(row), preview: row.text.slice(0, 180),
          }))) };
      }
      const create = operation === "generate" || operation === "import";
      const author = create || operation === "evolve";
      if (!author && !["approve", "revoke", "execute", "rollback", "feedback"].includes(operation)) return invalid;
      if (!create && (!validConversationId(id) || !Number.isSafeInteger(expected) || expected < 1)) return invalid;
      if (operation === "execute" && paused) return { status: 503, error: "feature_paused" };
      let spec;
      if (author) {
        spec = operation === "import" ? body.skill : body;
        const exact = operation === "import"
          ? fields(body, "operation", "skill", "evidence") && spec && typeof spec === "object" &&
            fields(spec, "format", "schema", "title", "recipe") && spec.format === "jarvis-personal-skill" && spec.schema === 1
          : fields(body, "operation", "title", "recipe", "evidence", ...(create ? [] : ["id", "expected"]));
        if (!exact || typeof spec.title !== "string" || !spec.title.trim() || spec.title.length > 96 ||
            typeof spec.recipe !== "string" || !Object.hasOwn(recipes, spec.recipe)) return invalid;
      } else if (!fields(body, "operation", "id", "expected", ...(operation === "rollback" ? ["target"] : []),
        ...(operation === "feedback" ? ["text", "target"] : []))) return invalid;
      if (operation === "feedback" && (typeof body.text !== "string" || body.text.length > 500 ||
          !Number.isSafeInteger(body.target) || body.target < 1 || body.target > expected ||
          (body.target !== expected && body.text.trim()))) return invalid;
      return transaction(() => {
        const skill = create ? null : find.get(owner, id);
        if (!create && !skill) return missing;
        if (skill && skill.latest !== expected) return conflict;
        if (operation === "feedback") {
          const note = body.text.trim();
          if (note && !version.get(owner, id, expected).runs) return { status: 409, error: "skill_no_runs" };
          if (note) saveFeedback.run(owner, id, expected, randomUUID(), note, Date.now());
          else removeFeedback.run(owner, id, body.target);
          return detail(owner, id);
        }
        if (operation === "revoke") {
          setApproved.run(null, owner, id);
          return detail(owner, id);
        }
        if (operation === "execute" && skill.approved !== expected) return { status: 409, error: "skill_not_approved" };
        if (operation === "rollback" && (!Number.isSafeInteger(body.target) || body.target < 1 || body.target >= expected))
          return invalid;
        const previous = skill && version.get(owner, id, operation === "rollback" ? body.target : expected);
        const recipe = author ? spec.recipe : previous.recipe;
        const manifest = author ? recipeView(recipe, recipes[recipe]) : JSON.parse(previous.manifest);
        const evidence = resolveEvidence(owner, author ? body.evidence : JSON.parse(previous.evidence), manifest, !author);
        if (!evidence) return stale;
        if (operation === "approve") {
          setApproved.run(expected, owner, id);
          return detail(owner, id);
        }
        if (operation === "execute") {
          run.run(Date.now(), owner, id, expected);
          return { status: 200, result: { version: expected, ...manifest,
            items: evidence.map(({ kind, text }) => ({ kind, text: text.slice(0, 600) })) } };
        }
        if (create ? count.get(owner).n >= 30 : expected >= 30) return { status: 409, error: "skill_cap" };
        const skillId = create ? randomUUID() : id;
        const next = create ? 1 : expected + 1;
        const pins = evidence.map(({ kind, id, recorded, digest }) => ({ kind, id, recorded, digest }));
        if (create) add.run(owner, skillId);
        else advance.run(next, owner, id);
        save.run(owner, skillId, next, recipe, JSON.stringify(manifest), author ? spec.title.trim() : previous.title, JSON.stringify(pins),
          Date.now(), operation, operation === "rollback" ? body.target : null);
        return detail(owner, skillId);
      });
    },
  };
}
