import { createAdaptiveUI, outcomeNames } from "./adaptive-intelligence.js";
export function createPersonalSkillsUI({ t, safe, button, api, render, current, errorText, authLost, projects }) {
  let library, skill, evidence, result, busy, error, comparison;
  let query = "";
  const kind = (id) => ({
    note: t("یادداشت مجاز", "Permitted note"), conversation: t("پرسش ثبت‌شده", "Recorded request"),
    workflow_run: t("اجرای ثبت‌شدهٔ گردش‌کار", "Recorded workflow run"),
    feedback: t("بازخورد مهارت", "Skill feedback"),
    task: t("کار انجام‌شده", "Completed task"), workflow: t("اجرای گردش‌کار", "Workflow run"),
  })[id] ?? id;
  const state = (item) => item.expired ? t("منقضی", "Expired") : item.approved === item.latest ? t("تأییدشده", "Approved") : t("پیش‌نویس", "Draft");
  const text = ([fa, en]) => t(fa, en);
  const adaptive = createAdaptiveUI({ t, safe, button, api, withRequest, change, projects });
  function view() {
    const head = skill?.versions[0];
    const controls = head ? `<section class="stack">
      <h3><bdi>${safe(head.title)}</bdi> · ${state(skill)}</h3>
      <p>${text(head.purpose)}</p><p>${text(head.instructions)}</p>
      <p class="sub">${t("مجوز: خواندن دادهٔ مالک. محدودیت: اجرای محلی بدون ابزار، شبکه یا هزینه.",
        "Permission: read owned data. Scope: local execution with no tools, network or spending.")}</p>
      <p>${t("تعداد شواهد", "Evidence count")} · ${head.evidence.length} ·
        ${head.confidence === "multiple_sources" ? t("چند شاهد", "Multiple sources") : t("یک شاهد", "Single source")}</p>
      ${skill.preview ? `<ul>${skill.preview.map((row) => `<li><bdi>${safe(kind(row.kind))} · ${safe(row.text)}</bdi></li>`).join("")}</ul>` :
        `<p role="status">${t("شواهد تغییر کرده‌اند. نسخه‌ای با شواهد فعلی بسازید.", "Evidence changed. Create a revision using current evidence.")}</p>`}
      <div class="controls">
      ${button("personal-approve", skill.expired ? t("بازاعتبارسنجی و تأیید", "Revalidate and approve") : t("تأیید این نسخه", "Approve this version"),
        "outline", busy || !skill.preview || (!skill.expired && skill.approved === head.version))}
      ${button("personal-revoke", t("لغو تأیید", "Revoke approval"), "outline", busy || skill.approved === null)}
      ${button("personal-execute", t("اجرای محلی", "Run locally"), "outline", busy || !skill.preview || skill.expired || skill.approved !== head.version)}
      <a class="outline" href="/api/personal-skills?id=${encodeURIComponent(skill.id)}&amp;export=1">${t("خروجی الگو", "Export recipe")}</a></div>
      ${result ? `<h4>${t("خروجی اجرا", "Execution output")}</h4><p>${text(result.instructions)}</p>
        <ul>${result.items.map((row) => `<li><bdi>${safe(kind(row.kind))} · ${safe(row.text)}</bdi></li>`).join("")}</ul>` : ""}
      ${head.runs || result ? `<form id="personal-feedback" class="stack">
        <label>${t("بازخورد قابل انتخاب برای نسخه‌های بعدی", "Feedback you can select for later versions")}
          <textarea name="feedback" dir="auto" maxlength="500" rows="2">${safe(head.feedback)}</textarea></label>
        <label>${t("نتیجهٔ گزارش‌شدهٔ اجرا", "Reported run outcome")} <select name="outcome">
          <option value="">${t("بدون نتیجه", "No outcome")}</option>
          ${Object.entries(outcomeNames).map(([id, caption]) => `<option value="${id}" ${head.outcome === id ? "selected" : ""}>${text(caption)}</option>`).join("")}</select></label>
        <button type="submit" class="outline">${t("ذخیرهٔ بازخورد (خالی برای حذف)", "Save feedback (empty to remove)")}</button>
        </form>` : ""}
      <details><summary>${t("تاریخچهٔ نسخه‌ها", "Version history")}</summary>
        <ul>${skill.versions.map((row) => `<li><bdi>v${row.version} · ${safe(row.title)} ·
          ${row.evidence.length} · ${row.runs} ${t("اجرا", "runs")}</bdi>
          ${row.version < head.version && (row.feedback || row.outcome) ? `<p><bdi>${safe(row.feedback)} ${row.outcome ? text(outcomeNames[row.outcome]) : ""}</bdi>
            ${button("personal-forget-feedback-" + row.version, t("حذف بازخورد این نسخه", "Remove version feedback"), "outline", busy)}</p>` : ""}
          ${row.version < head.version ? button("personal-compare-" + row.version, t("مقایسه با نسخهٔ فعلی", "Compare with current"), "outline", busy) : ""}
          ${row.version < head.version ? button("personal-rollback-" + row.version, t("بازگردانی به پیش‌نویس", "Restore as draft"), "outline", busy) : ""}
        </li>`).join("")}</ul></details>
      ${comparison ? `<section class="stack"><h4>${t("مقایسهٔ نسخه‌ها", "Version comparison")} · v${comparison.before} → v${comparison.after}</h4>
        <p>${t("شواهد افزوده، حذف‌شده و اصلاح‌شده", "Evidence added, removed and revised")}
          · <bdi>${comparison.added} / ${comparison.removed} / ${comparison.revised}</bdi></p>
        <p>${t("تعداد اجرا در هر نسخه", "Runs by version")} · <bdi>${comparison.runsBefore} → ${comparison.runsAfter}</bdi></p>
        <p>${comparison.recipeChanged ? t("الگوی اجرا تغییر کرده است.", "The recipe changed.") : ""}
          ${comparison.titleChanged ? t("عنوان تغییر کرده است.", "The title changed.") : ""}
          ${comparison.outcomeBefore || comparison.outcomeAfter ? (comparison.outcomeBefore ? text(outcomeNames[comparison.outcomeBefore]) : "—")
            + " → " + (comparison.outcomeAfter ? text(outcomeNames[comparison.outcomeAfter]) : "—") : ""}</p></section>` : ""}
      </section>` : "";
    return `<section id="personal-skills" class="surface stack" aria-busy="${Boolean(busy)}">
      <h2>${t("مهارت‌های خصوصی", "Private skills")}</h2>
      <p class="sub">${t("منابع را جست‌وجو و انتخاب کنید، سپس پیش‌نویس مهارت را بررسی و تأیید کنید.",
        "Find and select sources, then review and approve the draft skill.")}</p>
      <p role="status">${error ? safe(errorText(error)) : ""}</p>
      <div class="controls">${button("personal-refresh", t("تازه‌سازی کتابخانه", "Refresh library"), "outline", busy)}
      ${(library?.skills ?? []).map((item) => button("personal-open-" + item.id, safe(item.title) + " · " + state(item), "outline", busy)).join("")}</div>
      ${controls}
      ${adaptive.view()}
      <form id="personal-find" class="controls">
        <label>${t("جست‌وجوی شواهد در سوابق شخصی", "Find evidence in your history")}
        <input name="query" type="search" dir="auto" maxlength="120" value="${safe(query)}"></label>
        <button type="submit" class="outline" ${busy ? "disabled" : ""}>${t("یافتن شواهد", "Find evidence")}</button>
      </form>
      ${evidence ? `<form id="personal-author" class="stack">
        <fieldset><legend>${t("شواهد انتخابی، حداکثر هشت مورد", "Choose up to eight sources")}</legend>
          ${evidence.length ? evidence.map((row, index) => `<p><label>
            <input type="checkbox" name="evidence" value="${index}"> <bdi>${safe(kind(row.kind))} · ${safe(row.preview)}</bdi></label></p>`).join("")
            : t("شاهدی پیدا نشد.", "No evidence found.")}</fieldset>
        <label>${t("الگوی اجرا", "Recipe")} <select name="recipe">${(library?.recipes ?? []).map((row) =>
          `<option value="${safe(row.id)}" ${head?.id === row.id ? "selected" : ""}>${text(row.purpose)}</option>`).join("")}</select></label>
        <label>${t("نام مهارت", "Skill name")} <input name="title" dir="auto" maxlength="96" value="${safe(head?.title ?? "")}"></label>
        <label>${t("ورود الگو (JSON)", "Import recipe (JSON)")} <textarea name="import" dir="ltr" maxlength="2048" rows="2"></textarea></label>
        <div class="controls">
          <button name="operation" value="generate" type="submit" class="outline">${t("ساخت پیش‌نویس", "Generate draft")}</button>
          ${head ? `<button name="operation" value="evolve" type="submit" class="outline">${t("ساخت نسخهٔ تازه", "Create revision")}</button>` : ""}
          <button name="operation" value="import" type="submit" class="outline">${t("ورود با شواهد انتخابی", "Import with selected evidence")}</button>
        </div></form>` : ""}</section>`;
  }
  const list = () => api("personal-skills");
  async function withRequest(work) {
    const owner = current();
    if (!owner || busy) return;
    busy = true;
    error = "";
    const publish = (update) => { if (current() === owner) update(); };
    try {
      await work(publish);
    } catch (err) {
      if (current() === owner && err.message === "auth") authLost();
      else publish(() => { error = err.message; });
    } finally {
      publish(() => { busy = false; render(); });
    }
  }
  async function change(body, publish) {
    const response = await api("personal-skills", body);
    if (response.result) {
      publish(() => { result = response.result; });
      return;
    }
    publish(() => { skill = response.skill; result = comparison = null; });
    const updated = await list();
    publish(() => { library = updated; });
  }
  return {
    view,
    prepare: adaptive.prepare,
    clear() { library = skill = evidence = result = busy = error = comparison = null; query = ""; adaptive.clear(); },
    load() { if (!library) return withRequest(async (publish) => {
      const next = await list();
      publish(() => { library = next; });
    }); },
    submit(form, submitter) {
      if (form.id.startsWith("adaptive-")) return adaptive.submit(form, submitter);
      const values = new FormData(form);
      if (form.id === "personal-feedback") return withRequest((publish) => change({
        operation: "feedback", id: skill.id, expected: skill.latest, target: skill.latest, text: values.get("feedback"), outcome: values.get("outcome") || null,
      }, publish));
      if (form.id === "personal-find") return withRequest(async (publish) => {
        const nextQuery = values.get("query");
        const response = await api("personal-skills", { operation: "discover", query: nextQuery });
        publish(() => { evidence = response.evidence; query = nextQuery; });
      });
      return withRequest(async (publish) => {
        const operation = submitter?.value ?? "generate";
        const refs = values.getAll("evidence").map((index) => {
          const { kind, id, revision } = evidence[Number(index)];
          return { kind, id, revision };
        });
        if (operation === "import") {
          let input;
          try { input = JSON.parse(values.get("import")); }
          catch { throw Error("skill_invalid"); }
          return change({ operation, skill: input, evidence: refs }, publish);
        }
        const edit = { operation, recipe: values.get("recipe"), title: values.get("title"), evidence: refs };
        return change(operation === "evolve" ? { ...edit, id: skill.id, expected: skill.latest } : edit, publish);
      });
    },
    click(action) {
      if (action.startsWith("personal-adaptive-")) return adaptive.click(action);
      return withRequest(async (publish) => {
        if (action === "personal-refresh") {
          const next = await list();
          publish(() => { library = next; skill = result = comparison = null; });
          return;
        }
        if (action.startsWith("personal-open-")) {
          const next = await api("personal-skills?id=" + encodeURIComponent(action.slice(14)));
          publish(() => { skill = next.skill; result = comparison = null; });
          return;
        }
        if (!skill) return;
        const compare = /^personal-compare-(\d+)$/u.exec(action);
        if (compare) {
          const next = await api("personal-skills", { operation: "compare", id: skill.id,
            expected: skill.latest, target: Number(compare[1]) });
          publish(() => { comparison = next.comparison; });
          return;
        }
        const forget = /^personal-forget-feedback-(\d+)$/u.exec(action);
        if (forget) return change({ id: skill.id, expected: skill.latest, operation: "feedback",
          target: Number(forget[1]), text: "" }, publish);
        const rollback = /^personal-rollback-(\d+)$/u.exec(action);
        return change({ id: skill.id, expected: skill.latest, operation: rollback ? "rollback" : action.slice(9),
          ...(rollback ? { target: Number(rollback[1]) } : {}) }, publish);
      });
    },
  };
}
