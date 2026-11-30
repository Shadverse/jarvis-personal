import { parseCsv } from "./document-analysis.mjs";
import { reportPeriod, csvCell } from "./reports.mjs";

import { currencyDigits, kinds, metrics } from "./business-shared.mjs";
export { currencies, kinds, metrics, sources, businessBodyLimit } from "./business-shared.mjs";
const day = 86_400_000;
export const dayLabel = (value) => new Date(value).toISOString().slice(0, 10);


export function businessPeriod(period = "month", now = Date.now()) {
  if (period !== "year") return reportPeriod(new URLSearchParams({ period }), now);
  const today = Math.floor(now / day) * day;
  return reportPeriod(new URLSearchParams({ period: "custom", from: dayLabel(today - 364 * day), to: dayLabel(today) }), now);
}

export function amount(value, digits) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim().replace(/[۰-۹٠-٩]/gu, (digit) => String(digit.charCodeAt(0) & 15))
    .replaceAll("٫", ".");
  if (!/^\d{1,10}(?:\.\d{1,2})?$/u.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > digits) return null;
  const result = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, "0"));
  return result > 0 ? result : null;
}
export function label(value, max = 120) {
  const text = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return text.length > 0 && text.length <= max && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text) ? text : null;
}
export function entry(value, currency) {
  if (!kinds.includes(value?.kind) || typeof value.date !== "string") return null;
  const ms = Date.parse(value.date + "T00:00:00Z");
  if (!/^20\d{2}-\d{2}-\d{2}$/u.test(value.date) || !Number.isFinite(ms) || dayLabel(ms) !== value.date) return null;
  const title = label(value.title, 160);
  const minor = amount(value.amount, value.kind === "activity" ? 0 : currencyDigits[currency]);
  return title && minor && (value.kind !== "activity" || minor <= 1440) ? { kind: value.kind, date: value.date, title, minor } : null;
}
export function ledgerRows(tables) {
  const result = [];
  for (const { rows } of tables) {
    if (!Array.isArray(rows) || rows.length < 2 ||
        rows[0].map(x => String(x).trim().toLowerCase()).join(",") !== "date,kind,amount,title") return null;
    for (const row of rows.slice(1)) {
      if (row.every(value => value === "")) continue;
      if (row.length !== 4 || result.length >= 240) return null;
      const [date, kind, amount, title] = row;
      result.push({ date, kind, amount, title });
    }
  }
  return result.length ? result : null;
}
export function csvLedger(bytes) {
  const { rows, truncated } = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, ""));
  return truncated ? null : ledgerRows([{ rows }]);
}
export function exportRows(report) {
  const { organization, period, totals, previous, projects } = report;
  return [["organization", organization.name], ["currency", organization.currency],
    ["UTC", period.from, period.to], ["metric", "current_minor_or_count", "previous_minor_or_count"],
    ...metrics.map(name => [name, totals[name], previous[name] ?? ""]),
    ["date", "kind", "minor_units_or_minutes", "title", "source"],
    ...report.entries.map(r => [r.date,r.kind,r.minor,r.title,r.source]),
    ["project", "tasks_current", "completed_current"], ...projects.map(r => [r.name,r.tasks,r.completed])];
}
export const businessCsv = (report) => "\uFEFF" + exportRows(report).map(row => row.map(csvCell).join(",")).join("\r\n");
