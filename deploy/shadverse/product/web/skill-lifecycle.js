export function createSkillLifecycle({ t, safe, button, kind, api, withRequest, change, currentSkill, projects,
  retentionChanged }) {
  let retention, review, improvement;
  let query = "", projectId = null;
  const date = (ms) => ms == null ? t("نامشخص", "Unknown")
    : safe(new Intl.DateTimeFormat(t("fa-IR", "en"), { dateStyle: "medium" }).format(ms));
  const clearSkill = () => { review = improvement = null; query = ""; projectId = null; };
  return {
    clearSkill,
    clear() { retention = null; clearSkill(); },
    settings() {
      return `<section class="stack">
        ${button("personal-retention", t("تنظیم نگه‌داری تاریخچه", "Run-history retention"))}
        ${retention ? `<form id="personal-retention" class="stack">
          <label>${t("مدت نگه‌داری اجراها و بازخورد هر اجرا", "Keep runs and per-run feedback")}
          <select name="days">${retention.options.map((days) => `<option value="${days ?? ""}" ${retention.days === days ? "selected" : ""}>
            ${days === null ? t("بدون انقضا", "Indefinitely") : days + " " + t("روز", "days")}</option>`).join("")}</select></label>
          <p>${t("سقف زمانی، سوابق قدیمی اجرای مهارت را حذف می‌کند. حافظه، پروژه، نسخه‌های مهارت و ممیزی حفظ می‌شوند.",
            "A time limit removes older skill run records. Memory, projects, skill versions and audit records are preserved.")}</p>
          <button type="submit" class="outline">${t("ذخیرهٔ مدت نگه‌داری", "Save retention")}</button>
          ${retention.removed !== undefined ? `<p role="status">${t("رکوردهای حذف‌شده", "Removed records")} · ${retention.removed}</p>` : ""}
        </form>` : ""}</section>`;
    },
    view() {
      return `<details class="stack" ${review || improvement != null ? "open" : ""}>
        <summary>${t("بازسازی شواهد و پیشنهاد بهبود", "Evidence recovery and improvement")}</summary>
        <form id="personal-evidence-review" class="stack">
          <label>${t("محدودهٔ منابع جایگزین", "Replacement source scope")}
            <select name="project">${[[null, t("فضای شخصی", "Personal space")], ...projects()].map(([id, label]) =>
              `<option value="${safe(id ?? "")}" ${id === projectId ? "selected" : ""}>${safe(label)}</option>`).join("")}</select></label>
          <label>${t("جست‌وجوی منبع معتبر", "Search valid sources")}
            <input name="query" dir="auto" maxlength="120" value="${safe(query)}"></label>
          <button type="submit" class="outline">${t("بررسی شواهد نسخه", "Review version evidence")}</button>
        </form>
        ${review ? `<ul>${review.evidence.map((item) => `<li><bdi>${safe(kind(item.kind))} · ${date(item.recorded)}</bdi> ·
          ${item.status === "current" ? `<bdi>${safe(item.preview)}</bdi>` : item.status === "revoked"
            ? t("لغوشده", "Revoked") : t("تغییرکرده یا خارج از محدوده", "Changed or outside this scope")}</li>`).join("")}</ul>
          ${review.candidates.length ? `<form id="personal-rebuild" class="stack">
            <fieldset><legend>${t("همهٔ شواهد نسخهٔ تازه را انتخاب کنید", "Select all evidence for the new version")}</legend>
              ${review.candidates.map((item, index) => `<p><label><input type="checkbox" name="evidence" value="${index}">
                <bdi>${safe(kind(item.kind))} · ${date(item.recorded)} · ${safe(item.preview)}</bdi></label></p>`).join("")}
            </fieldset>
            <button type="submit" class="outline">${t("بازسازی به‌عنوان پیش‌نویس", "Rebuild as draft")}</button></form>`
            : `<p>${t("منبع معتبر پیدا نشد.", "No eligible source found.")}</p>`}` : ""}
        ${button("personal-improvement", t("پیشنهاد بر اساس نتیجهٔ اجرا", "Suggest from run outcomes"))}
        ${improvement === false ? `<p>${t("نتیجه‌ای برای پیشنهاد اصلاح ثبت نشده است.", "No reported outcome calls for revision.")}</p>` : ""}
        ${improvement ? `<p>${t("نتایج نیازمند اصلاح یا ناموفق", "Needs revision or unsuccessful")}
          · <bdi>${improvement.needsRevision + improvement.unsuccessful}/${improvement.rated}</bdi></p>
          <p>${t(...improvement.guidance)}</p>
          ${button("personal-improvement-draft", t("ذخیرهٔ پیشنهاد به‌عنوان پیش‌نویس", "Save suggestion as a draft"))}` : ""}
      </details>`;
    },
    submit(form) {
      const data = new FormData(form);
      const skill = currentSkill();
      return withRequest(async (publish) => {
        if (form.id === "personal-retention") {
          const days = data.get("days") ? Number(data.get("days")) : null;
          if (days !== null && !confirm(t("سوابق اجرای قدیمی‌تر از مدت انتخاب‌شده حذف می‌شوند. ادامه می‌دهید؟",
            "Run records older than this window will be removed. Continue?"))) return;
          const next = await api("personal-skills", { operation: "set-retention", days,
            expected: retention.days, acknowledged: days !== null });
          publish(() => { retention = next.retention; improvement = null; retentionChanged(); });
        } else if (form.id === "personal-evidence-review") {
          const scope = data.get("project") || null;
          const text = data.get("query");
          const next = await api("personal-skills", { operation: "evidence-review", id: skill.id,
            expected: skill.latest, projectId: scope, query: text });
          publish(() => { review = next.review; projectId = scope; query = text; });
        } else {
          const evidence = data.getAll("evidence").map((index) => {
            const { kind, id, revision } = review.candidates[Number(index)];
            return { kind, id, revision };
          });
          await change({ operation: "rebuild-evidence", id: skill.id, expected: skill.latest, projectId, evidence }, publish);
        }
      });
    },
    click(action) {
      return withRequest(async (publish) => {
        if (action === "personal-retention") {
          const next = await api("personal-skills", { operation: "retention" });
          publish(() => { retention = next.retention; });
          return;
        }
        const skill = currentSkill();
        if (!skill) return;
        const context = { id: skill.id, expected: skill.latest };
        if (action === "personal-improvement-draft") {
          await change({ operation: "draft-improvement", ...context, language: t("fa", "en") }, publish);
          return;
        }
        const next = await api("personal-skills", { operation: "improvement", ...context });
        publish(() => { improvement = next.improvement ?? false; });
      });
    },
  };
}
