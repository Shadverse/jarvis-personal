import { createHash, randomUUID } from "node:crypto";
import { adaptiveIntent, adaptiveTokens, analyzeAdaptive, normalizeAdaptive } from "./adaptive-analysis.mjs";
import { openSkillToolBoundary } from "./skill-tool-boundary.mjs";
import { openSkillRuns, skillOutcomes } from "./skill-runs.mjs";
import { openUserIntelligence } from "./user-intelligence.mjs";
import { validConversationId } from "./conversations.mjs";

const approvalWindow = 30 * 86_400_000;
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
    kinds: ["task", "workflow", "workflow_run", "conversation", "feedback"],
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

export function openPersonalSkills(db, { clock = Date.now, analyzer = analyzeAdaptive, tenant = "creator", mock } = {}) {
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
    CREATE TABLE IF NOT EXISTS personal_evidence_revocations (
      owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, source TEXT NOT NULL, recorded INTEGER NOT NULL,
      PRIMARY KEY(owner,kind,source)
    );
    CREATE TABLE IF NOT EXISTS personal_skill_reviews (
      owner INTEGER NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, expires INTEGER NOT NULL,
      PRIMARY KEY(owner,id,version),
      FOREIGN KEY(owner,id,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS private_skill_approval_grants (
      owner INTEGER NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, grant_id TEXT NOT NULL,
      PRIMARY KEY(owner,id,version),
      FOREIGN KEY(owner,id,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS personal_skill_outcomes (
      owner INTEGER NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, outcome TEXT NOT NULL,
      PRIMARY KEY(owner,id,version),
      FOREIGN KEY(owner,id,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS personal_skill_feedback (
      owner INTEGER NOT NULL, skill TEXT NOT NULL, version INTEGER NOT NULL,
      id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, recorded INTEGER NOT NULL,
      PRIMARY KEY(owner,skill,version),
      FOREIGN KEY(owner,skill,version) REFERENCES personal_skill_versions(owner,id,version) ON DELETE CASCADE
    );
  `);
  const runs = openSkillRuns(db);
  const revocations = db.prepare("SELECT 1 FROM personal_evidence_revocations WHERE owner=? AND kind=? AND source=?");
  const revokeSource = db.prepare("INSERT OR IGNORE INTO personal_evidence_revocations VALUES(?,?,?,?)");
  const profile = openUserIntelligence(db, { inspect: inspectSource, revoke(owner, project, ref) {
    return inspectSource(owner, project, ref).status === "current" &&
      Boolean(revokeSource.run(owner, ref.kind, ref.id, clock()).changes);
  } });
  const ownedProject = db.prepare("SELECT 1 FROM workspace_projects WHERE owner=? AND id=?");
  const scoped = {
    notes: db.prepare(`SELECT id,'note' AS kind,text FROM personal_notes
      WHERE owner=? AND project_id IS ? AND context_allowed=1 AND kind='preference' ORDER BY updated DESC,id LIMIT 48`),
    conversations: db.prepare(`SELECT CAST(id AS TEXT) AS id,'conversation' AS kind,substr(message,1,800) AS text
      FROM conversation_turns WHERE owner=? AND project_id IS ? ORDER BY id DESC LIMIT 96`),
    activity: db.prepare(`SELECT id,kind,text,pattern FROM (
      SELECT t.id,'task' AS kind,t.title AS text,t.title AS pattern,t.completed AS recent
        FROM project_tasks t JOIN workspace_projects p ON p.id=t.project_id
        WHERE p.owner=? AND p.id IS ? AND t.completed IS NOT NULL
      UNION ALL
      SELECT w.id,'workflow',w.cadence,'scheduled ' || w.cadence,w.last_run
        FROM workspace_workflows w JOIN workspace_projects p ON p.id=w.project AND p.owner=w.owner
        WHERE w.owner=? AND w.project IS ? AND w.last_run IS NOT NULL AND w.last_result IS NOT NULL
      UNION ALL
      SELECT n.id,'workflow_run',w.cadence,'workflow ' || w.id,n.created
        FROM workspace_notifications n JOIN workspace_workflows w ON w.id=n.workflow AND w.owner=n.owner
        JOIN workspace_projects p ON p.id=w.project AND p.owner=w.owner
        WHERE n.owner=? AND w.project IS ?
      ) ORDER BY recent DESC,id LIMIT 64`),
  };
  const evidenceScope = {
    note: db.prepare("SELECT project_id AS project FROM personal_notes WHERE owner=? AND id=?"),
    conversation: db.prepare("SELECT project_id AS project FROM conversation_turns WHERE owner=? AND id=?"),
    task: db.prepare(`SELECT t.project_id AS project FROM project_tasks t JOIN workspace_projects p ON p.id=t.project_id
      WHERE p.owner=? AND t.id=?`),
    workflow: db.prepare("SELECT project FROM workspace_workflows WHERE owner=? AND id=?"),
    workflow_run: db.prepare(`SELECT w.project FROM workspace_notifications n
      JOIN workspace_workflows w ON w.id=n.workflow AND w.owner=n.owner WHERE n.owner=? AND n.id=?`),
  };
  const sourceQueries = {
    feedback: "SELECT id,text,recorded FROM personal_skill_feedback WHERE owner=?",
    note: "SELECT id, text, updated AS recorded FROM personal_notes WHERE owner=? AND context_allowed=1",
    conversation: "SELECT CAST(id AS TEXT) AS id,message AS text,created AS recorded FROM conversation_turns WHERE owner=?",
    task: `SELECT t.id, p.name || ' · ' || t.title AS text,t.completed AS recorded
      FROM project_tasks t JOIN workspace_projects p ON p.id=t.project_id WHERE p.owner=? AND t.completed IS NOT NULL`,
    workflow_run: `SELECT n.id,n.project_name || ' · ' || w.cadence AS text,n.created AS recorded
      FROM workspace_notifications n JOIN workspace_workflows w ON w.id=n.workflow AND w.owner=n.owner
      WHERE n.owner=?`,
    workflow: `SELECT w.id, p.name || ' · ' || w.cadence AS text,w.last_run AS recorded
      FROM workspace_workflows w JOIN workspace_projects p ON p.id=w.project AND p.owner=w.owner
      WHERE w.owner=? AND w.last_run IS NOT NULL AND w.last_result IS NOT NULL`,
  };
  const searchableText = { feedback: "text", note: "text", conversation: "message", task: "p.name || ' · ' || t.title",
    workflow: "p.name || ' · ' || w.cadence", workflow_run: "n.project_name || ' · ' || w.cadence" };
  const targetedId = { feedback: "id", note: "id", conversation: "conversation_turns.id", task: "t.id", workflow: "w.id", workflow_run: "n.id" };
  const sources = Object.fromEntries(Object.entries(sourceQueries).map(([kind, sql]) => [kind, {
    recent: db.prepare(sql + " AND instr(lower(" + searchableText[kind] + "),lower(?))>0 ORDER BY recorded DESC,1 DESC LIMIT 12"),
    one: db.prepare(sql + " AND " + targetedId[kind] + "=?"),
    ...(kind === "feedback" ? {} : {
      scoped: db.prepare(sql + " AND " + ({
        note: "project_id", conversation: "project_id", task: "p.id", workflow: "w.project", workflow_run: "w.project",
      })[kind] + " IS ? AND instr(lower(" + searchableText[kind] + "),lower(?))>0" +
        " AND NOT EXISTS(SELECT 1 FROM personal_evidence_revocations r WHERE r.owner=" + ({
          note: "personal_notes.owner", conversation: "conversation_turns.owner", task: "p.owner", workflow: "w.owner", workflow_run: "n.owner",
        })[kind] + " AND r.kind='" + kind + "' AND r.source=CAST(" + targetedId[kind] + " AS TEXT))" +
        " ORDER BY recorded DESC,1 DESC LIMIT 12"),
    }),
  }]));
  const find = db.prepare("SELECT * FROM personal_skills WHERE owner=? AND id=?");
  const versions = db.prepare(`SELECT v.*,f.text AS feedback,o.outcome
    FROM personal_skill_versions v LEFT JOIN personal_skill_feedback f
      ON f.owner=v.owner AND f.skill=v.id AND f.version=v.version
    LEFT JOIN personal_skill_outcomes o ON o.owner=v.owner AND o.id=v.id AND o.version=v.version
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

  const readReview = db.prepare("SELECT expires FROM personal_skill_reviews WHERE owner=? AND id=? AND version=?");
  const review = db.prepare(`INSERT INTO personal_skill_reviews VALUES(?,?,?,?)
    ON CONFLICT(owner,id,version) DO UPDATE SET expires=excluded.expires`);
  const readGrant = db.prepare("SELECT grant_id FROM private_skill_approval_grants WHERE owner=? AND id=? AND version=?");
  const grantApproval = db.prepare(`INSERT INTO private_skill_approval_grants VALUES(?,?,?,?)
    ON CONFLICT(owner,id,version) DO UPDATE SET grant_id=excluded.grant_id`);
  const readOutcome = db.prepare("SELECT outcome FROM personal_skill_outcomes WHERE owner=? AND id=? AND version=?");
  const saveOutcome = db.prepare(`INSERT INTO personal_skill_outcomes VALUES(?,?,?,?)
    ON CONFLICT(owner,id,version) DO UPDATE SET outcome=excluded.outcome`);
  const removeOutcome = db.prepare("DELETE FROM personal_skill_outcomes WHERE owner=? AND id=? AND version=?");
  const expiry = (owner, skill, row) => skill.approved === row.version
    ? readReview.get(owner, skill.id, row.version)?.expires ?? row.created + approvalWindow : null;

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
  function readSource(owner, { kind, id }) {
    return revocations.get(owner, kind, id) ? null : sources[kind].one.get(owner, kind === "conversation" ? Number(id) : id);
  }
  function inspectSource(owner, project, ref) {
    const { kind, id } = ref;
    const stamp = Number.isSafeInteger(ref.recorded) ? ref.recorded : null;
    if (revocations.get(owner, kind, id)) return { kind, recorded: stamp, status: "revoked" };
    if (!inScope(owner, [ref], project)) return { kind, recorded: stamp, status: "unavailable" };
    const row = readSource(owner, ref);
    if (!row || digest(row) !== ref.revision) return { kind, recorded: stamp, status: "unavailable" };
    return { kind, id, recorded: row.recorded, status: "current", preview: row.text.slice(0, 180) };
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
      const row = readSource(owner, ref);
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
      runs: row.runs, lastRun: row.last_run, outcome: row.outcome ?? null, feedback: row.feedback ?? "",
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
    return { status: 200, skill: { id, latest: skill.latest, approved: skill.approved, expires: expiry(owner, skill, current),
      expired: skill.approved !== null && expiry(owner, skill, current) <= clock(), versions: history.map(publicVersion),
      preview: evidence?.map(({ kind, text }) => ({ kind, text: text.slice(0, 180) })) ?? null } };
  }
  const readScope = (owner, project) => project === null || (validConversationId(project) && ownedProject.get(owner, project));
  const refKey = ({ kind, id }) => kind + "/" + id;
  function inScope(owner, refs, project) {
    // A legacy feedback reference has no independently verified project scope.
    return refs.every(({ kind, id }) => evidenceScope[kind]?.get(owner, kind === "conversation" ? Number(id) : id)?.project === project);
  }
  function retrospective(owner, project, sourceKinds, intent) {
    const rows = sourceKinds.flatMap((key) => key === "activity"
      ? scoped.activity.all(owner, project, owner, project, owner, project) : scoped[key].all(owner, project))
      .filter(({ kind, id }) => !revocations.get(owner, kind, id));
    const library = all.all(owner);
    return analyzer(rows, intent).flatMap(({ evidence, ...proposal }) => {
      const refs = [];
      for (const { kind, id } of evidence) {
        const row = readSource(owner, { kind, id });
        if (!row) return [];
        refs.push({ kind, id, recorded: row.recorded, revision: digest(row) });
      }
      const keys = new Set(refs.map(refKey));
      let related = null;
      let duplicate = false;
      for (const entry of library.filter(({ recipe }) => recipe === proposal.recipe)) {
        const row = version.get(owner, entry.id, entry.latest);
        const pins = JSON.parse(row.evidence);
        if (!inScope(owner, pins, project)) continue;
        const unchanged = pins.filter((pin) => refs.some((ref) => refKey(ref) === refKey(pin) && ref.revision === pin.digest)).length;
        if (unchanged === pins.length && unchanged === refs.length) duplicate = true;
        const overlap = pins.filter((pin) => keys.has(refKey(pin))).length;
        if (overlap && (!related || overlap > related.overlap)) {
          related = { id: entry.id, version: entry.latest, overlap, title: entry.title,
            outcome: readOutcome.get(owner, entry.id, entry.latest)?.outcome ?? null,
            performance: runs.summary(owner, entry.id, row.version, row.runs) };
        }
      }
      const explanation = refs.map((ref) => inspectSource(owner, project, ref));
      const identity = refs.map(({ kind, id, revision }) => ({ kind, id, revision }));
      if (explanation.some(({ status }) => status !== "current")) return [];
      return [{ ...proposal, refs, id: digest({ project, refs: identity, pattern: proposal.pattern }),
        explanation, related, duplicate }];
    });
  }
  function recommendations(owner, project, query) {
    const queryWords = adaptiveTokens(query);
    if (!queryWords.size) return [];
    const preference = adaptiveTokens(profile.read(owner, project).profile
      .filter((row) => row.enabled && row.origin === "confirmed").map(({ value }) => value).join(" "));
    const output = [];
    for (const entry of all.all(owner)) {
      if (entry.approved !== entry.latest) continue;
      const row = version.get(owner, entry.id, entry.latest);
      const refs = JSON.parse(row.evidence), manifest = JSON.parse(row.manifest);
      if (expiry(owner, entry, row) <= clock() || !inScope(owner, refs, project)) continue;
      const evidence = resolveEvidence(owner, refs, manifest, true);
      if (!evidence) continue;
      const words = adaptiveTokens(row.title + " " + evidence.map(({ text }) => text).join(" "));
      const matches = [...queryWords].filter((word) => words.has(word));
      if (!matches.length) continue;
      output.push({ id: entry.id, version: row.version, title: row.title, matches: matches.length,
        score: matches.length * 2 + Number(matches.some((word) => preference.has(word))) });
    }
    return output.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 5);
  }
  const tool = openSkillToolBoundary(db, { tenant, clock, mock, verify(owner, id, expected, project, permission) {
    if (!readScope(owner, project)) return null;
    const skill = find.get(owner, id);
    if (!skill || skill.latest !== expected || skill.approved !== expected) return null;
    const row = version.get(owner, id, expected);
    const validUntil = expiry(owner, skill, row);
    const approvalId = readGrant.get(owner, id, expected)?.grant_id;
    if (!approvalId || validUntil <= clock()) return null;
    const manifest = JSON.parse(row.manifest);
    const refs = JSON.parse(row.evidence);
    if (!manifest.permissions.includes(permission) || !inScope(owner, refs, project)) return null;
    const evidence = resolveEvidence(owner, refs, manifest, true);
    return evidence ? { approvalId, validUntil, evidenceCount: evidence.length } : null;
  } });

  function appendRevision(owner, skill, row, manifest, evidence, operation, restoredFrom = null) {
    if (skill.latest >= 30) return { status: 409, error: "skill_cap" };
    const next = skill.latest + 1;
    const pins = evidence.map(({ kind, id, recorded, digest }) => ({ kind, id, recorded, digest }));
    advance.run(next, owner, skill.id);
    save.run(owner, skill.id, next, row.recipe, JSON.stringify(manifest), row.title, JSON.stringify(pins),
      clock(), operation, restoredFrom);
    return detail(owner, skill.id);
  }

  const improvement = (summary) => summary.needsRevision + summary.unsuccessful > 0 ? {
    needsRevision: summary.needsRevision, unsuccessful: summary.unsuccessful, rated: summary.rated,
    guidance: ["خلاصه را با یک جمع‌بندی کوتاه شروع کنید، شواهد را جدا کنید و یک گام بعدی روشن بنویسید.",
      "Start with a brief summary, separate the evidence, and name one clear next step."],
  } : null;

  const service = {
    tool,
    cleanup() { transaction(() => runs.pruneDue(clock())); },
    list(owner) {
      return { skills: all.all(owner).map((entry) => ({
        ...entry, expired: entry.approved !== null &&
          expiry(owner, entry, { version: entry.latest, created: entry.created }) <= clock(),
      })), recipes: Object.entries(recipes).map(([id, recipe]) => recipeView(id, recipe)) };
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
      if (operation === "retention" || operation === "set-retention") {
        const exact = operation === "retention" ? fields(body, "operation")
          : fields(body, "operation", "days", "expected", "acknowledged");
        if (!exact) return invalid;
        return operation === "retention" ? runs.retention(owner)
          : transaction(() => runs.setRetention(owner, body, clock()));
      }
      if (["evidence-review", "rebuild-evidence", "improvement", "draft-improvement"].includes(operation)) {
        if (!validConversationId(id) || !Number.isSafeInteger(expected)) return invalid;
        const review = operation === "evidence-review", rebuild = operation === "rebuild-evidence";
        if (!fields(body, "operation", "id", "expected", ...(review || rebuild ? ["projectId"] : []),
            ...(review ? ["query"] : []), ...(rebuild ? ["evidence"] : []),
            ...(operation === "draft-improvement" ? ["language"] : []))) return invalid;
        if ((review || rebuild) && !readScope(owner, body.projectId)) return missing;
        if (review && (typeof body.query !== "string" || body.query.length > 120)) return invalid;
        if (operation === "draft-improvement" && !["fa", "en"].includes(body.language)) return invalid;
        return transaction(() => {
          const skill = find.get(owner, id);
          if (!skill) return missing;
          if (skill.latest !== expected) return conflict;
          const row = version.get(owner, id, expected);
          const refs = JSON.parse(row.evidence), manifest = JSON.parse(row.manifest);
          if (review) {
            const candidates = manifest.kinds.filter((kind) => Object.hasOwn(evidenceScope, kind))
              .flatMap((kind) => sources[kind].scoped.all(owner, body.projectId, body.query.trim()).map((item) => ({
                kind, id: item.id, recorded: item.recorded, revision: digest(item), preview: item.text.slice(0, 180),
              })));
            return { status: 200, review: { evidence: refs.map((ref) =>
              inspectSource(owner, body.projectId, { ...ref, revision: ref.digest })), candidates } };
          }
          if (rebuild) {
            const verified = resolveEvidence(owner, body.evidence, manifest);
            if (!verified || !inScope(owner, verified, body.projectId)) return stale;
            return appendRevision(owner, skill, row, manifest, verified, operation);
          }
          runs.prune(owner, clock());
          const advice = improvement(runs.summary(owner, id, expected, row.runs));
          if (operation === "improvement") return { status: 200, improvement: advice };
          if (!advice) return conflict;
          const guidance = advice.guidance[body.language === "fa" ? 0 : 1];
          if (manifest.guidance === guidance) return conflict;
          const verified = resolveEvidence(owner, refs, manifest, true);
          if (!verified) return stale;
          return appendRevision(owner, skill, row, { ...manifest, guidance }, verified, operation);
        });
      }
      if (["analyze", "propose", "infer", "profile", "profile-change", "profile-evidence", "profile-revoke-source", "recommend"].includes(operation)) {
        const project = body.projectId ?? null;
        if (!readScope(owner, project)) return { status: 404, error: "skill_missing" };
        if (operation === "profile") return profile.read(owner, project);
        if (operation === "profile-evidence") return profile.evidence(owner, project, body);
        if (operation === "profile-revoke-source") return transaction(() => profile.evidence(owner, project, body, true));
        if (operation === "profile-change") return transaction(() => profile.change(owner, project, body));
        const { request, sources: chosen } = body;
        if (typeof request !== "string" || request.length > 500) return invalid;
        if (operation === "recommend") return { status: 200, recommendations: paused ? [] : recommendations(owner, project, request) };
        const intent = request.trim() ? adaptiveIntent(request) : "discover";
        if (!intent || !Array.isArray(chosen) || !chosen.length || chosen.length > 3 ||
            new Set(chosen).size !== chosen.length || !chosen.every((key) => typeof key === "string" && Object.hasOwn(scoped, key))) return invalid;
        transaction(() => runs.prune(owner, clock()));
        const proposals = retrospective(owner, project, [...chosen].sort(), intent);
        if (operation === "analyze") return { status: 200, proposals };
        const selected = proposals.find((proposal) => proposal.id === body.proposal);
        if (!selected) return stale;
        if (operation === "infer") return transaction(() => profile.inference(owner, project, selected));
        if (selected.duplicate) return { status: 409, error: "skill_duplicate" };
        const suggestion = selected.related;
        if (intent === "improve" && (!suggestion || body.expected !== suggestion.version || body.id !== suggestion.id))
          return conflict;
        const draft = { title: intent === "improve" ? suggestion.title : selected.title[0],
          recipe: selected.recipe, evidence: selected.refs };
        return intent === "improve"
          ? service.change(owner, { operation: "evolve", id: suggestion.id, expected: suggestion.version, ...draft }, paused)
          : service.change(owner, { operation: "generate", ...draft }, paused);
      }
      if (operation === "timeline" || operation === "run-feedback") {
        const exact = operation === "timeline"
          ? fields(body, "operation", "id", ...(Object.hasOwn(body, "cursor") ? ["cursor"] : []))
          : fields(body, "operation", "id", "runId", "expected", "outcome", "text");
        if (!exact || !validConversationId(id)) return invalid;
        if (!find.get(owner, id)) return missing;
        return transaction(() => {
          const now = clock();
          runs.prune(owner, now);
          return operation === "timeline" ? runs.history(owner, id, body.cursor) : runs.feedback(owner, id, body, now);
        });
      }
      if (operation === "compare") {
        if (!validConversationId(id) || !Number.isSafeInteger(expected) || !Number.isSafeInteger(body.target)) return invalid;
        const before = version.get(owner, id, body.target), after = version.get(owner, id, expected);
        if (!before || !after) return missing;
        transaction(() => runs.prune(owner, clock()));
        const left = new Map(JSON.parse(before.evidence).map((pin) => [refKey(pin), pin]));
        const right = new Map(JSON.parse(after.evidence).map((pin) => [refKey(pin), pin]));
        const count = (keys, match) => [...keys].filter(([key, pin]) => match(key, pin)).length;
        return { status: 200, comparison: { before: before.version, after: after.version,
          recipeChanged: before.recipe !== after.recipe, titleChanged: before.title !== after.title,
          guidanceChanged: (JSON.parse(before.manifest).guidance ?? "") !== (JSON.parse(after.manifest).guidance ?? ""),
          performanceBefore: runs.summary(owner, id, before.version, before.runs),
          performanceAfter: runs.summary(owner, id, after.version, after.runs),
          added: count(right, (key) => !left.has(key)), removed: count(left, (key) => !right.has(key)),
          revised: count(right, (key, pin) => left.has(key) && left.get(key).digest !== pin.digest),
          runsBefore: before.runs, runsAfter: after.runs,
          outcomeBefore: readOutcome.get(owner, id, before.version)?.outcome ?? null,
          outcomeAfter: readOutcome.get(owner, id, after.version)?.outcome ?? null } };
      }
      if (operation === "discover") {
        const query = body.query ?? "";
        if (!(fields(body, "operation") || fields(body, "operation", "query")) ||
            typeof query !== "string" || query.length > 120) return invalid;
        return { status: 200, evidence: Object.entries(sources).flatMap(([kind, source]) =>
          source.recent.all(owner, query.trim()).filter(({ id }) => !revocations.get(owner, kind, id)).map((row) => ({
            kind, id: row.id, recorded: row.recorded, revision: digest(row), preview: row.text.slice(0, 180),
          }))) };
      }
      const create = operation === "generate" || operation === "import";
      const author = create || operation === "evolve";
      if (!author && !["approve", "revoke", "execute", "rollback", "feedback", "revise-instructions"].includes(operation)) return invalid;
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
        ...(operation === "feedback" ? ["text", "target", ...(Object.hasOwn(body, "outcome") ? ["outcome"] : [])] : []),
        ...(operation === "revise-instructions" ? ["guidance"] : []))) return invalid;
      if (operation === "revise-instructions" && (typeof body.guidance !== "string" || body.guidance.length > 500))
        return invalid;
      if (operation === "feedback" && (typeof body.text !== "string" || body.text.length > 500 ||
          !Number.isSafeInteger(body.target) || body.target < 1 || body.target > expected ||
          (body.outcome !== undefined && body.outcome !== null && !skillOutcomes.includes(body.outcome)) ||
          (body.target !== expected && (body.text.trim() || body.outcome)))) return invalid;
      return transaction(() => {
        const skill = create ? null : find.get(owner, id);
        if (!create && !skill) return missing;
        if (skill && skill.latest !== expected) return conflict;
        if (operation === "feedback") {
          const note = body.text.trim();
          if ((note || body.outcome) && !version.get(owner, id, expected).runs) return { status: 409, error: "skill_no_runs" };
          if (note) saveFeedback.run(owner, id, expected, randomUUID(), note, Date.now());
          else removeFeedback.run(owner, id, body.target);
          if (body.outcome) saveOutcome.run(owner, id, expected, body.outcome);
          else if (body.outcome === null || !note) removeOutcome.run(owner, id, body.target);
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
        if (operation === "execute" && expiry(owner, skill, previous) <= clock())
          return { status: 409, error: "skill_expired" };
        const priorManifest = previous ? JSON.parse(previous.manifest) : null;
        const manifest = author ? recipeView(recipe, recipes[recipe]) : priorManifest;
        if (operation === "evolve" && priorManifest.guidance) manifest.guidance = priorManifest.guidance;
        if (operation === "revise-instructions") {
          const guidance = body.guidance.trim();
          if (guidance === (manifest.guidance ?? "")) return conflict;
          manifest.guidance = guidance;
        }
        const evidence = resolveEvidence(owner, author ? body.evidence : JSON.parse(previous.evidence), manifest, !author);
        if (!evidence) return stale;
        if (operation === "approve") {
          review.run(owner, id, expected, clock() + approvalWindow);
          grantApproval.run(owner, id, expected, randomUUID());
          setApproved.run(expected, owner, id);
          return detail(owner, id);
        }
        if (operation === "execute") {
          const now = clock();
          runs.prune(owner, now);
          const record = runs.record(owner, id, expected, now);
          run.run(now, owner, id, expected);
          return { status: 200, result: { version: expected, run: record, ...manifest,
            items: evidence.map(({ kind, text }) => ({ kind, text: text.slice(0, 600) })) } };
        }
        if (create && all.all(owner).some((entry) => {
          if (entry.recipe !== recipe || normalizeAdaptive(entry.title) !== normalizeAdaptive(spec.title)) return false;
          const existing = JSON.parse(version.get(owner, entry.id, entry.latest).evidence);
          return existing.length === evidence.length && evidence.every((source) =>
            existing.some((pin) => refKey(pin) === refKey(source) && pin.digest === source.digest));
        })) return { status: 409, error: "skill_duplicate" };
        if (create ? count.get(owner).n >= 30 : expected >= 30) return { status: 409, error: "skill_cap" };
        const skillId = create ? randomUUID() : id;
        const next = create ? 1 : expected + 1;
        const pins = evidence.map(({ kind, id, recorded, digest }) => ({ kind, id, recorded, digest }));
        if (create) add.run(owner, skillId);
        else advance.run(next, owner, id);
        save.run(owner, skillId, next, recipe, JSON.stringify(manifest), author ? spec.title.trim() : previous.title, JSON.stringify(pins),
          clock(), operation, operation === "rollback" ? body.target : null);
        return detail(owner, skillId);
      });
    },
  };
  return service;
}
