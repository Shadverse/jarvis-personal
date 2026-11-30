import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { businessPeriod, currencies, dayLabel, entry, kinds, label, metrics, sources } from "./business-data.mjs";

const db = new DatabaseSync(workerData.file);
db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS business_organizations (
  owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL,
  name TEXT NOT NULL, currency TEXT NOT NULL, widgets TEXT NOT NULL, project TEXT,
  PRIMARY KEY(owner,id), UNIQUE(owner,name));
CREATE TABLE IF NOT EXISTS business_entries (
  owner INTEGER NOT NULL, org TEXT NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL,
  minor INTEGER NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL, settled INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(owner,org,id), FOREIGN KEY(owner,org) REFERENCES business_organizations(owner,id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS business_entry_period ON business_entries(owner,org,date);
CREATE TABLE IF NOT EXISTS business_sources (
  owner INTEGER NOT NULL, org TEXT NOT NULL, source TEXT NOT NULL, digest TEXT NOT NULL,
  synced INTEGER NOT NULL, imported INTEGER NOT NULL, PRIMARY KEY(owner,org,source,digest),
  FOREIGN KEY(owner,org) REFERENCES business_organizations(owner,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS business_kpis (
  owner INTEGER NOT NULL, org TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
  metric TEXT NOT NULL, goal INTEGER NOT NULL, PRIMARY KEY(owner,org,id),
  FOREIGN KEY(owner,org) REFERENCES business_organizations(owner,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS business_history (
  owner INTEGER NOT NULL, org TEXT NOT NULL, id TEXT NOT NULL, recorded INTEGER NOT NULL,
  snapshot TEXT NOT NULL, PRIMARY KEY(owner,org,id),
  FOREIGN KEY(owner,org) REFERENCES business_organizations(owner,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS business_schedules (
  owner INTEGER NOT NULL, org TEXT NOT NULL, period TEXT NOT NULL, due INTEGER NOT NULL,
  PRIMARY KEY(owner,org), FOREIGN KEY(owner,org) REFERENCES business_organizations(owner,id) ON DELETE CASCADE);`);

const organizations = db.prepare("SELECT id,name,currency,widgets,project FROM business_organizations WHERE owner=? ORDER BY name");
const owned = db.prepare("SELECT id,name,currency,widgets,project FROM business_organizations WHERE owner=? AND id=?");
const entriesFor = db.prepare("SELECT id,date,kind,minor,title,source,settled FROM business_entries WHERE owner=? AND org=? AND date BETWEEN ? AND ? ORDER BY date DESC,id");
const allTotals = db.prepare(`SELECT kind,SUM(minor) AS minor FROM business_entries
  WHERE owner=? AND org=? AND date BETWEEN ? AND ? AND kind NOT IN ('receivable','payable') GROUP BY kind`);
const balances = db.prepare(`SELECT kind,SUM(minor) AS minor FROM business_entries WHERE owner=? AND org=?
  AND date<=? AND (settled=0 OR settled>=?) AND kind IN ('receivable','payable') GROUP BY kind`);
const projectTotals = db.prepare(`SELECT p.name,COUNT(t.id) AS tasks,COUNT(t.completed) AS completed
  FROM workspace_projects p LEFT JOIN project_tasks t ON t.project_id=p.id
  WHERE p.owner=? AND p.id=? GROUP BY p.id`);
const kpis = db.prepare("SELECT id,name,metric,goal FROM business_kpis WHERE owner=? AND org=? ORDER BY name");
const history = db.prepare("SELECT id,recorded FROM business_history WHERE owner=? AND org=? ORDER BY recorded DESC LIMIT 40");
const day = 86_400_000;
const cadence = { day: 1, week: 7, month: 30, year: 365 };

function report(owner, org, periodName, now = Date.now()) {
  const period = businessPeriod(periodName, now);
  if (!period) return { error: "invalid" };
  const start = period.start - (period.end - period.start);
  const previousEnd = dayLabel(period.start - day);
  const current = Object.fromEntries(kinds.map(kind => [kind,0]));
  const previous = { ...current };
  for (const [into, from, to, boundary] of [
    [current, period.from, period.to, period.end], [previous, dayLabel(start), previousEnd, period.start],
  ]) {
    for (const row of allTotals.all(owner,org.id,from,to)) into[row.kind] = row.minor;
    for (const row of balances.all(owner,org.id,to,boundary)) into[row.kind] = row.minor;
    into.profit = into.income - into.expense;
  }
  const projects = org.project ? projectTotals.all(owner, org.project) : [];
  current.tasks = projects[0]?.tasks ?? 0;
  current.completed = projects[0]?.completed ?? 0;
  const entries = entriesFor.all(owner,org.id,period.from,period.to);
  const trends = new Map();
  for (const { date, kind, minor } of entries) {
    if (kind !== "income" && kind !== "expense" && kind !== "activity") continue;
    const row = trends.get(date) ?? { date, income: 0, expense: 0, activity: 0 };
    row[kind] += minor;
    trends.set(date,row);
  }
  const targets = kpis.all(owner,org.id).map(item => {
    const actual = current[item.metric];
    const ceiling = ["expense","receivable","payable"].includes(item.metric);
    return { ...item, actual, ceiling, breached: ceiling ? actual > item.goal : actual < item.goal };
  });
  const alerts = targets.filter(item => item.breached);
  const signals = current.expense > 0 && previous.expense > 0 && current.expense * 2 >= previous.expense * 3
    ? ["expense_increase"] : [];
  return { organization: { ...org, widgets: JSON.parse(org.widgets) }, method: "deterministic_ledger_v1",
    period: { ...period, period: periodName, previousFrom: dayLabel(start), previousTo: previousEnd },
    totals: current, previous, projects, availableProjects: db.prepare("SELECT id,name FROM workspace_projects WHERE owner=? ORDER BY name").all(owner), trend: [...trends.values()].reverse(), entries, targets, alerts, signals,
    sources: db.prepare(`SELECT source,MAX(synced) AS lastSync,SUM(imported) AS imported FROM business_sources
      WHERE owner=? AND org=? GROUP BY source ORDER BY source`).all(owner,org.id),
    history: history.all(owner,org.id), schedule: db.prepare("SELECT period,due FROM business_schedules WHERE owner=? AND org=?").get(owner,org.id) ?? null,
  };
}

function transact(fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const result = fn(); db.exec("COMMIT"); return result; }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}
function save(owner, org, period, now) {
  const snapshot = report(owner, org, period, now);
  delete snapshot.history;
  delete snapshot.availableProjects;
  snapshot.entries = snapshot.entries.slice(0, 120);
  const id = randomUUID();
  db.prepare("INSERT INTO business_history VALUES (?,?,?,?,?)").run(owner,org.id,id,now,JSON.stringify(snapshot));
  db.prepare(`DELETE FROM business_history WHERE owner=? AND org=? AND id NOT IN
    (SELECT id FROM business_history WHERE owner=? AND org=? ORDER BY recorded DESC,id DESC LIMIT 40)`)
    .run(owner,org.id,owner,org.id);
  return { saved: id };
}
function command(owner, body) {
  if (body.operation === "tick") {
    const eligible = `FROM business_schedules s JOIN users u ON u.id=s.owner WHERE s.due<=?
      AND NOT EXISTS(SELECT 1 FROM member_suspensions q WHERE q.user=s.owner)
      AND NOT EXISTS(SELECT 1 FROM workspace_workflow_settings f WHERE f.owner=s.owner AND f.paused=1)
      AND (u.role='creator' OR NOT EXISTS(
        SELECT 1 FROM member_plans m WHERE m.owner=s.owner AND (m.plan='free' OR m.expires<=?)
      ))`;
    const due = db.prepare(`SELECT s.owner,s.org ${eligible} ORDER BY s.due LIMIT 4`);
    const eligibleRow = db.prepare(`SELECT s.owner,s.org,s.period ${eligible} AND s.owner=? AND s.org=?`);
    const asOf = Date.now();
    for (const ref of due.all(asOf,asOf)) transact(() => {
      const now = Date.now();
      const row = eligibleRow.get(now,now,ref.owner,ref.org);
      if (!row) return;
      const org = owned.get(row.owner,row.org);
      save(row.owner,org,row.period,now);
      db.prepare("UPDATE business_schedules SET due=? WHERE owner=? AND org=?").run(now+cadence[row.period]*day,row.owner,row.org);
    });
    return {};
  }
  if (body.operation === "list") return { organizations: organizations.all(owner).map(({id,name,currency}) => ({id,name,currency})) };
  if (body.operation === "create") {
    const name = label(body.name);
    if (!name || !currencies.includes(body.currency)) return { error: "invalid" };
    return transact(() => {
      if (organizations.all(owner).length >= 12) return { error: "limit" };
      const id = randomUUID();
      const result = db.prepare("INSERT OR IGNORE INTO business_organizations VALUES (?,?,?,?,?,NULL)")
        .run(owner,id,name,body.currency,JSON.stringify(["financial","projects","activity"]));
      return result.changes ? { id } : { error: "business_duplicate" };
    });
  }
  const org = typeof body.org === "string" ? owned.get(owner,body.org) : null;
  if (!org) return { error: "business_missing" };
  const { id } = org;
  const period = Object.hasOwn(cadence,body.period) ? body.period : "month";
  if (body.operation === "report") return report(owner,org,period);
  if (body.operation === "history") {
    const item = typeof body.id === "string" ? db.prepare("SELECT snapshot FROM business_history WHERE owner=? AND org=? AND id=?")
      .get(owner,id,body.id) : null;
    return item ? { ...JSON.parse(item.snapshot), history:history.all(owner,id) } : { error: "business_missing" };
  }
  return transact(() => {
    if (body.operation === "entry" || body.operation === "import") {
      const imported = body.operation === "import";
      const rows = imported && Array.isArray(body.rows) ? body.rows : [body];
      const records = rows.map(row => entry(row,org.currency));
      if (!rows.length || rows.length > 240 || records.some(row => !row)) return { error: "invalid" };
      if (imported && (!sources.includes(body.source) || !/^[a-f0-9]{64}$/u.test(body.digest))) return { error: "invalid" };
      if (imported && db.prepare("SELECT 1 FROM business_sources WHERE owner=? AND org=? AND digest=?")
        .get(owner,id,body.digest)) return { added: 0, duplicate: true };
      const count = db.prepare("SELECT COUNT(*) AS n FROM business_entries WHERE owner=? AND org=?").get(owner,id).n;
      if (count + rows.length > 3000) return { error: "limit" };
      const insert = db.prepare("INSERT INTO business_entries(owner,org,id,date,kind,minor,title,source) VALUES (?,?,?,?,?,?,?,?)");
      const source = imported ? body.source : "manual";
      for (const row of records) insert.run(owner,id,randomUUID(),row.date,row.kind,row.minor,row.title,source);
      if (imported) db.prepare("INSERT INTO business_sources VALUES (?,?,?,?,?,?)").run(owner,id,source,body.digest,Date.now(),rows.length);
      return { added: rows.length };
    }
    if (body.operation === "settle" && typeof body.id === "string") {
      const now = Date.now();
      const result = db.prepare(`UPDATE business_entries SET settled=? WHERE owner=? AND org=? AND id=?
        AND kind IN ('receivable','payable') AND settled=0 AND date<=?`).run(now,owner,id,body.id,dayLabel(now));
      return result.changes ? { ok:true } : { error:"business_missing" };
    }
    if (body.operation === "widgets" && Array.isArray(body.widgets) && body.widgets.length <= 3 &&
        body.widgets.every(w => ["financial","projects","activity"].includes(w))) {
      db.prepare("UPDATE business_organizations SET widgets=? WHERE owner=? AND id=?").run(JSON.stringify([...new Set(body.widgets)]),owner,id);
      return { ok:true };
    }
    if (body.operation === "project" && (body.project === null || (typeof body.project === "string" &&
        db.prepare("SELECT id FROM workspace_projects WHERE owner=? AND id=?").get(owner,body.project)))) {
      db.prepare("UPDATE business_organizations SET project=? WHERE owner=? AND id=?").run(body.project,owner,id);
      return { ok:true };
    }
    if (body.operation === "kpi" && label(body.name) && metrics.includes(body.metric) &&
        Number.isSafeInteger(body.goal) && body.goal > 0 && body.goal <= 1e12) {
      if (kpis.all(owner,id).length >= 12) return { error:"limit" };
      db.prepare("INSERT INTO business_kpis VALUES (?,?,?,?,?,?)").run(owner,id,randomUUID(),label(body.name),body.metric,body.goal);
      return { ok:true };
    }
    if (body.operation === "save") return save(owner,org,period,Date.now());
    if (body.operation === "schedule" && Object.hasOwn(cadence,body.period)) {
      db.prepare(`INSERT INTO business_schedules VALUES (?,?,?,?) ON CONFLICT(owner,org) DO UPDATE
        SET period=excluded.period,due=excluded.due`).run(owner,id,period,Date.now()+cadence[period]*day);
      return { ok:true };
    }
    if (body.operation === "cancel-schedule") {
      db.prepare("DELETE FROM business_schedules WHERE owner=? AND org=?").run(owner,id);
      return { ok:true };
    }
    return { error:"invalid" };
  });
}

parentPort.on("message", ({ request, owner, body }) => {
  try { parentPort.postMessage({ request, result: command(owner, body) }); }
  catch { parentPort.postMessage({ request, result: { error:"business_unavailable" } }); }
});
