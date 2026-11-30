import { statfsSync } from "node:fs";
import { openCredits } from "./credits.mjs";

const day = 86_400_000;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
function parseDate(value) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value ?? "")) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && isoDay(ms) === value ? ms : null;
}
export function reportPeriod(query, now = Date.now()) {
  const today = Math.floor(now / day) * day;
  const period = query.get("period") ?? "week";
  const length = { day: 1, week: 7, month: 30 };
  if (period !== "custom" && !Object.hasOwn(length, period)) return null;
  const start = period === "custom" ? parseDate(query.get("from")) : today - (length[period] - 1) * day;
  const end = period === "custom" ? parseDate(query.get("to")) : today;
  if (start === null || end === null || start > end || end > today || end - start >= 366 * day) return null;
  return { period, from: isoDay(start), to: isoDay(end), start, end: end + day, timezone: "UTC" };
}

export function openReports(db, stateDir) {
  const credits = openCredits(db);
  const columns = db.prepare("PRAGMA table_info(model_attempts)").all();
  const modelRecorded = columns.length > 0;
  const evidence = columns.some(({ name }) => name === "evidence") ? "evidence" : "'legacy_unknown'";
  const created = db.prepare("SELECT COUNT(*) AS count FROM users WHERE created>=? AND created<?");
  const activity = db.prepare(`SELECT COUNT(*) AS turns, COUNT(DISTINCT owner) AS activeAccounts
    FROM conversation_turns WHERE created>=? AND created<?`);
  const subscriptions = db.prepare(`SELECT plan,term,COUNT(*) AS redeemed FROM plan_codes
    WHERE redeemed>=? AND redeemed<? GROUP BY plan,term ORDER BY plan,term`);
  const security = db.prepare(`SELECT operation,COUNT(*) AS count FROM (
    SELECT 'guardian:'||operation AS operation FROM guardian_audit WHERE time>=? AND time<?
    UNION ALL SELECT 'command:'||operation FROM command_center_audit WHERE recorded>=? AND recorded<?
    UNION ALL SELECT 'registration:'||operation FROM registration_audit WHERE recorded>=? AND recorded<?
    UNION ALL SELECT 'session:revoke' FROM account_session_audit WHERE recorded>=? AND recorded<?
  ) GROUP BY operation ORDER BY operation`);
  return function report(period, services) {
    const { start, end } = period;
    const models = modelRecorded ? db.prepare(`SELECT route,model,${evidence} AS evidence,COUNT(*) AS attempts,
      COUNT(CASE WHEN status='completed' THEN 1 END) AS completed,
      COUNT(CASE WHEN status='rejected' THEN 1 END) AS rejected,
      COUNT(CASE WHEN status='uncertain' THEN 1 END) AS uncertain,
      COUNT(CASE WHEN status='pending' THEN 1 END) AS pending,
      COUNT(total) AS receipts,SUM(total) AS tokens,ROUND(AVG(latency)) AS averageLatencyMs
      FROM model_attempts WHERE started>=? AND started<? GROUP BY route,model,${evidence}
      ORDER BY model,route,evidence`).all(start, end).map((row) => ({
        ...row, provider: row.model.split("/")[0],
      })) : [];
    const trend = new Map();
    for (let time = start; time < end; time += day) {
      trend.set(isoDay(time), { date: isoDay(time), turns: 0, attempts: modelRecorded ? 0 : null, simulatedAttempts: modelRecorded ? 0 : null });
    }
    for (const row of db.prepare(`SELECT date(created/1000,'unixepoch') AS date,COUNT(*) AS count
      FROM conversation_turns WHERE created>=? AND created<? GROUP BY date`).all(start, end)) trend.get(row.date).turns = row.count;
    if (modelRecorded) {
      for (const row of db.prepare(`SELECT date(started/1000,'unixepoch') AS date,
        COUNT(CASE WHEN ${evidence} <> 'simulated' THEN 1 END) AS attempts,
        COUNT(CASE WHEN ${evidence} = 'simulated' THEN 1 END) AS simulatedAttempts
        FROM model_attempts WHERE started>=? AND started<? GROUP BY date`).all(start, end)) {
        trend.get(row.date).attempts = row.attempts;
        trend.get(row.date).simulatedAttempts = row.simulatedAttempts;
      }
    }
    let disk = null;
    try {
      const { bsize, blocks, bavail } = statfsSync(stateDir);
      disk = { capacityBytes: bsize * blocks, availableBytes: bsize * bavail };
    } catch { /* The filesystem measurement is unavailable. */ }
    return {
      period, accounts: { registered: created.get(start, end).count, ...activity.get(start, end) },
      subscriptions: subscriptions.all(start, end), models, modelRecorded,
      trend: [...trend.values()], quota: services.quota,
      ...(services.paid && { paidAccounting: {
        currency: "IRR", evidence: services.paidEvidence, global: services.paid.global, budget: services.paid.budget,
      } }),
      financial: { currency: "USD", revenueMicros: null, providerExpenseMicros: null, grossProfitMicros: null, grossMarginPercent: null },
      credits: credits.view(start, end),
      system: { sampledAt: Date.now(), uptimeSeconds: Math.floor(process.uptime()), cpu: process.cpuUsage(),
        rssBytes: process.memoryUsage.rss(), disk, ...services.health },
      security: security.all(start, end, start, end, start, end, start, end),
    };
  };
}

export function csvCell(value) {
  const raw = String(value ?? "");
  const escaped = typeof value === "string" && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r\n])/u.test(raw) ? "'" + raw : raw;
  return '"' + escaped.replaceAll('"', '""') + '"';
}

export function reportCsv(report) {
  const totals = (section, object, label = "") => Object.entries(object).map(([key, value]) => [section, label, key, value]);
  const { cpu, disk, ...system } = report.system;
  const rows = [
    ["section", "group", "metric", "value"],
    ...totals("period", { from: report.period.from, to: report.period.to, timezone: report.period.timezone }),
    ...totals("accounts", report.accounts),
    ...(report.paidAccounting ? [
      ...totals("paid", { currency: report.paidAccounting.currency, evidence: report.paidAccounting.evidence }),
      ...totals("paid", report.paidAccounting.global.daily, "UTC day"),
      ...totals("paid", report.paidAccounting.global.monthly, "UTC month"),
    ] : []),
    ...report.subscriptions.flatMap(({ plan, term, redeemed }) => totals("subscriptions", { redeemed }, plan + "/" + term)),
    ...totals("models", { accountingAvailable: report.modelRecorded }),
    ...report.models.flatMap(({ route, model, evidence, provider, ...values }) =>
      totals("models", values, provider + " " + model + " " + route + " " + evidence)),
    ...totals("quota_current", report.quota ?? { status: "unconfigured" }),
    ...report.trend.flatMap(({ date, ...values }) => totals("trend", values, date)),
    ...totals("financial", report.financial),
    ...totals("credits_simulation", report.credits),
    ...totals("system_current", { ...system, cpuUserMicros: cpu.user, cpuSystemMicros: cpu.system, ...disk }),
    ...report.security.flatMap(({ operation, count }) => totals("security_retained", { count }, operation)),
  ];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
