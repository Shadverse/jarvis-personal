import { outcomeNames } from "./adaptive-intelligence.js";

export function skillTimeline({ timeline, activeRun, t, safe, button }) {
  const date = (ms) => safe(new Intl.DateTimeFormat(t("fa-IR", "en"), {
    dateStyle: "medium", timeStyle: "short",
  }).format(ms));
  const title = ([fa, en]) => t(fa, en);
  return `
    ${timeline ? `<section class="stack"><h4>${t("تاریخچهٔ خصوصی اجرا", "Private run history")}</h4>
      <p class="sub">${t("این سوابق مربوط به تهیهٔ خلاصهٔ محلی‌اند. نتیجه را شما گزارش می‌کنید.",
        "These records track local briefs. Outcomes are reported by you.")}</p>
      ${timeline.runs.length ? `<ul>${timeline.runs.map((item) => `<li>
        <bdi>v${item.version} · ${date(item.started)} · ${item.outcome ? title(outcomeNames[item.outcome]) : t("بدون نتیجه", "Unrated")}</bdi>
        <div><small><bdi>${safe(item.id)}</bdi></small></div>
        ${button("personal-run-open-" + item.id, t("بازخورد این اجرا", "Feedback for this run"))}
      </li>`).join("")}</ul>` : `<p>${t("اجرای قابل ردیابی ثبت نشده است.", "No individually tracked runs.")}</p>`}
      ${timeline.next ? button("personal-timeline-next", t("اجراهای قدیمی‌تر", "Older runs")) : ""}
      ${button("personal-timeline-close", t("بستن تاریخچه", "Close history"))}</section>` : ""}
    ${activeRun ? `<form id="personal-run-feedback" class="stack">
      <h4>${t("نتیجهٔ این اجرای محلی", "Outcome of this local run")} · v${activeRun.version}</h4>
      <p><bdi>${date(activeRun.started)}</bdi> · <small><bdi>${safe(activeRun.id)}</bdi></small></p>
      <label>${t("نتیجهٔ گزارش‌شده", "Reported outcome")} <select name="outcome">
        <option value="">${t("بدون نتیجه", "Unrated")}</option>
        ${Object.entries(outcomeNames).map(([id, caption]) =>
          `<option value="${id}" ${activeRun.outcome === id ? "selected" : ""}>${title(caption)}</option>`).join("")}
      </select></label>
      <label>${t("بازخورد خصوصی", "Private feedback")} <textarea name="feedback" maxlength="500" rows="2" dir="auto">${safe(activeRun.feedback)}</textarea></label>
      <button class="outline" type="submit">${t("ذخیرهٔ نتیجهٔ این اجرا", "Save run outcome")}</button>
    </form>` : ""}`;
}
