// Provider-independent analysis over bounded, owner-authorized source rows.
export const normalizeAdaptive = (value) => value.normalize("NFKC").toLowerCase()
  .replace(/[يى]/gu, "ی").replace(/ك/gu, "ک").replace(/[\u064b-\u065f\u0670]/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function adaptiveIntent(message) {
  const input = normalizeAdaptive(message);
  if (!/(?:مهارت|\bskills?\b)/u.test(input)) return null;
  if (/(?:به روز|بروز|بهروزرسان|\bupdate\b|\bimprove\b)/u.test(input)) return "improve";
  if (/(?:اصلاح|تصحیح|\bcorrections?\b)/u.test(input) && /(?:بساز|ساخت|استخراج|\bcreate\b|\bgenerate\b)/u.test(input)) return "corrections";
  if (/(?:استخراج|کشف|\bdiscover\b|\bextract\b)/u.test(input)) return "discover";
  return null;
}
const correctionCue = /(?:اصلاح کن|تصحیح کن|به جای|دوباره بنویس|\bcorrect\b|\brevise\b|\binstead of\b)/u;
const stop = new Set("برای که این من را در از و با به the for with and from please".split(" "));
export const adaptiveTokens = (text) => new Set(normalizeAdaptive(text).split(" ")
  .filter((value) => value.length >= 3 && !stop.has(value)));

const patterns = {
  workflow: { recipe: "project", category: "workflows", title: ["مرور گردش‌کار تکرارشونده", "Recurring workflow review"] },
  corrections: { recipe: "conversation", category: "quality", title: ["مرور اصلاحات تکرارشونده", "Review recurring corrections"] },
  style: { recipe: "style", category: "working_style", title: ["مرور ترجیحات کاری", "Review working preferences"] },
};

export function analyzeAdaptive(rows, intent) {
  const groups = new Map();
  const add = (key, row) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  };
  for (const row of rows) {
    const text = normalizeAdaptive(row.text);
    if (row.kind === "note") {
      for (const word of adaptiveTokens(row.text)) add("style/" + word, row);
    }
    if (row.kind === "conversation" && correctionCue.test(text)) add("corrections/" + correctionCue.exec(text)[0], row);
    if (row.kind === "workflow_run") add("workflow-run/" + row.pattern, row);
    if (row.kind === "workflow" || row.kind === "task") {
      for (const key of adaptiveTokens(row.pattern)) add("workflow/" + key, row);
    }
  }
  const unique = new Set();
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length).flatMap(([key, group]) => {
    const [groupKind] = key.split("/");
    const pattern = groupKind === "workflow-run" ? "workflow" : groupKind;
    const distinct = [...new Map(group.map((row) => [
      pattern === "corrections" ? normalizeAdaptive(row.text) : row.kind + "/" + row.id, row,
    ])).values()];
    if (distinct.length < 2 || (intent === "corrections" && pattern !== "corrections")) return [];
    const signature = distinct.map(({ kind, id }) => kind + "/" + id).sort().join(",");
    if (unique.has(signature)) return [];
    unique.add(signature);
    const topic = groupKind === "workflow-run" ? null : key.split("/")[1]?.slice(0, 36);
    const description = patterns[pattern];
    return [{ pattern, ...description, title: topic ? description.title.map((label) => label + " · " + topic) : description.title,
      evidence: distinct.slice(0, 8), count: distinct.length }];
  }).slice(0, 8);
}
