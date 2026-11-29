const labels = {
  working_style: ["شیوهٔ کار", "Working style"], communication: ["ارتباط", "Communication"],
  requirements: ["نیازهای تکراری", "Recurring requirements"], quality: ["معیار کیفیت", "Quality standards"],
  workflows: ["گردش‌کار", "Workflows"], project_context: ["زمینهٔ پروژه", "Project context"],
  decisions: ["الگوهای تصمیم", "Decision patterns"], constraints: ["قیود صریح", "Explicit constraints"],
};
export const outcomeNames = {
  helpful: ["مفید", "Helpful"], needs_revision: ["نیازمند اصلاح", "Needs revision"],
  unsuccessful: ["ناموفق", "Unsuccessful"],
};

export function createAdaptiveUI({ t, safe, button, api, withRequest, change, projects, kind, sourceRevoked }) {
  let generation = 0;
  let request = "", scope = null, sourceKinds = [], proposals, recommendations, profile, edit, reviewed;
  const words = ([fa, en]) => t(fa, en);
  const profileRequest = (projectId) => api("personal-skills", { operation: "profile", projectId });
  function clear() {
    generation++;
    request = ""; scope = null; sourceKinds = []; proposals = recommendations = profile = edit = reviewed = null;
  }
  function prepare(message, projectId) {
    clear();
    request = message;
    scope = projectId;
  }
  function requestLocally(work) {
    const started = generation;
    return withRequest((publish) => work((update) => publish(() => {
      if (generation === started) update();
    })));
  }
  function evidenceList(rows, inferenceId) {
    const date = (value) => value === null ? t("زمان ثبت در دسترس نیست", "Recorded date unavailable")
      : safe(new Intl.DateTimeFormat(t("fa-IR", "en"), { dateStyle: "medium", timeStyle: "short" }).format(value));
    return `<ul>${rows.map((row, index) => `<li><bdi>${safe(kind(row.kind))} · ${date(row.recorded)}</bdi>
      ${row.status === "current" ? `<p dir="auto"><bdi>${safe(row.preview)}</bdi></p>${row.id ? `<small><bdi>${safe(row.id)}</bdi></small>` : ""}
        ${inferenceId ? button("personal-adaptive-revoke-" + inferenceId + "/" + index,
          t("قطع استفادهٔ تطبیقی از منبع", "Revoke adaptive use of source")) : ""}`
        : `<p>${row.status === "revoked" ? t("استفاده از منبع لغو شده است.", "Source use was revoked.")
            : t("منبع تغییر کرده یا دیگر در دسترس نیست.", "Source changed or is no longer available.")}</p>`}</li>`).join("")}</ul>`;
  }
  function view() {
    const rationale = {
      style: t("اصطلاح مشترک در ترجیحات مجاز تکرار شده است.", "A term recurred in opted-in preferences."),
      workflow: t("فعالیت‌های ثبت‌شده الگوی مشترک دارند.", "Recorded activities share a pattern."),
      corrections: t("نشانهٔ مشابه در درخواست‌های اصلاحی جداگانه دیده شده است.", "Separate correction requests share a cue."),
    };
    const category = (id) => words(labels[id]);
    const target = profile?.profile.find((row) => row.id === edit);
    const choices = [[null, t("فضای شخصی", "Personal space")], ...projects()];
    const scopes = choices.map(([id, name]) => `<option value="${safe(id ?? "")}" ${id === scope ? "selected" : ""}>${safe(name)}</option>`).join("");
    const sources = { conversations: t("درخواست‌های گفت‌وگو", "Conversation requests"),
      notes: t("ترجیحات مجاز حافظه", "Opted-in preference notes"),
      activity: t("کارهای پایان‌یافته و گردش‌کارهای پروژه", "Completed tasks and project workflows") };
    return `<section class="stack">
      <h3>${t("هوش تطبیقی محلی", "Local adaptive intelligence")}</h3>
      <p class="sub">${t("کشف مبتنی بر قواعد است. منبع و محدوده را برای این درخواست مشخص کنید.",
        "Discovery uses local rules. Choose the sources and scope for this request.")}</p>
      <form id="adaptive-request" class="stack">
        <label>${t("محدوده", "Scope")} <select name="scope">${scopes}</select></label>
        <label>${t("درخواست یا زمینهٔ کار", "Request or work context")}
          <input name="request" maxlength="500" dir="auto" value="${safe(request)}"></label>
        <fieldset><legend>${t("منابع مجاز این جست‌وجو", "Authorized sources for this search")}</legend>
          ${Object.entries(sources).map(([id, label]) => `<label><input type="checkbox" name="source"
            value="${id}" ${sourceKinds.includes(id) ? "checked" : ""}> ${label}</label>`).join(" ")}
        </fieldset>
        <div class="controls">
          <button class="outline" type="submit" value="analyze">${t("کشف پیشنهادها", "Discover proposals")}</button>
          <button class="outline" type="submit" value="recommend">${t("مهارت‌های تأییدشدهٔ مرتبط", "Relevant approved skills")}</button>
          <button class="outline" type="submit" value="profile">${t("پروفایل من", "My profile")}</button>
        </div>
      </form>
      ${proposals ? `<h4>${t("پیشنهادها", "Proposals")}</h4>${proposals.length ? proposals.map((row) => `<div class="stack">
        <bdi>${safe(words(row.title))} · ${row.count} ${t("شاهد", "sources")}</bdi>
        <details><summary>${t("دلیل و شواهد پیشنهاد", "Why this was suggested")}</summary>
          <p>${rationale[row.pattern]}</p>${evidenceList(row.explanation)}</details>
        ${row.related ? `<span><bdi>${safe(row.related.title)}</bdi> · ${row.duplicate
          ? t("شواهد تکراری", "Duplicate evidence") : t("نامزد بهبود", "Improvement candidate")}
          ${row.related.outcome ? " · " + words(outcomeNames[row.related.outcome]) : ""}</span>
          ${row.related.performance.needsRevision + row.related.performance.unsuccessful > 0
            ? `<p>${t("نتیجه‌های گزارش‌شده پیشنهاد می‌کنند دستور را پیش از اجرای بعدی مرور کنید.",
              "Reported outcomes suggest reviewing the guidance before another run.")}
              · ${row.related.performance.needsRevision + row.related.performance.unsuccessful} / ${row.related.performance.rated}</p>` : ""}
          ${button("personal-open-" + row.related.id, t("بازکردن مهارت برای اصلاح", "Open skill to revise"))}` : ""}
        <div class="controls">${button("personal-adaptive-propose-" + row.id, t("ساخت پیش‌نویس", "Create draft"), "outline", row.duplicate)}
          ${button("personal-adaptive-infer-" + row.id, t("ذخیره به‌عنوان استنباط", "Save as inference"))}</div>
        </div>`).join("") : `<p>${t("الگوی کافی پیدا نشد.", "No supported pattern was found.")}</p>`}` : ""}
      ${recommendations ? `<h4>${t("مهارت‌های مرتبط", "Relevant skills")}</h4>
        ${recommendations.length ? recommendations.map((row) => button("personal-open-" + row.id,
          safe(row.title) + " · " + row.score)).join("") : `<p>${t("مهارت تأییدشدهٔ مرتبطی پیدا نشد.", "No relevant approved skill was found.")}</p>`}` : ""}
      ${profile ? `<h4>${t("پروفایل خصوصی", "Private profile")}</h4>
      ${profile.profile.map((row) => `<section class="stack"><p>${category(row.category)} ·
        ${row.origin === "confirmed" ? t("تأییدشده توسط شما", "Confirmed by you") : t("استنباط محلی", "Local inference")}
        ${row.evidenceCount ? " · " + row.evidenceCount + " " + t("شاهد", "sources") : ""}
        ${row.enabled ? "" : " · " + t("غیرفعال", "Disabled")} <bdi>${safe(row.value)}</bdi></p>
        ${row.invalidated ? `<p role="status">${t("استنباط به‌دلیل تغییر یا لغو شواهد نامعتبر است.", "Inference invalidated by changed or revoked evidence.")}</p>` : ""}
        ${reviewed?.id === row.id ? evidenceList(reviewed.evidence, row.id) : ""}
        <div class="controls">
          ${row.origin === "inferred" ? button("personal-adaptive-evidence-" + row.id, t("بازبینی شواهد", "Review evidence")) : ""}
          ${button("personal-adaptive-edit-" + row.id, t("اصلاح یا تأیید", "Correct or confirm"))}
          ${button("personal-adaptive-toggle-" + row.id, row.enabled ? t("غیرفعال‌کردن", "Disable") : t("فعال‌کردن", "Enable"))}
          ${button("personal-adaptive-remove-" + row.id, t("حذف", "Remove"))}</div></section>`).join("")}
      <form id="adaptive-profile" class="stack">
        <label>${t("نوع اطلاعات", "Category")} <select name="category">${profile.categories.map((id) =>
          `<option value="${id}" ${target?.category === id ? "selected" : ""}>${category(id)}</option>`).join("")}</select></label>
        <label>${t("اطلاعات تأییدشده", "Confirmed information")} <input name="value" required maxlength="500" dir="auto" value="${safe(target?.value ?? "")}"></label>
        <button class="outline" type="submit">${target ? t("ذخیرهٔ اصلاح", "Save correction") : t("افزودن", "Add")}</button>
      </form>` : ""}</section>`;
  }
  return {
    view, clear, prepare,
    submit(form, submitter) {
      const data = new FormData(form);
      if (form.id === "adaptive-profile") {
        const item = profile.profile.find((row) => row.id === edit);
        const action = item ? "edit" : "add";
        return requestLocally(async (publish) => {
          const next = await api("personal-skills", { operation: "profile-change", projectId: scope, action,
            category: data.get("category"), value: data.get("value"), ...(item && { id: item.id, expected: item.updated }) });
          publish(() => { profile = next; edit = reviewed = null; });
        });
      }
      return requestLocally(async (publish) => {
        const projectId = data.get("scope") || null;
        const input = data.get("request");
        const picks = data.getAll("source");
        const operation = submitter?.value || "analyze";
        const response = operation === "profile" ? await profileRequest(projectId)
          : await api("personal-skills", { operation, projectId, request: input, sources: picks });
        publish(() => {
          if (scope !== projectId) profile = null;
          scope = projectId;
          request = input;
          sourceKinds = picks;
          proposals = response.proposals;
          recommendations = response.recommendations;
          if (operation === "profile") profile = response;
          edit = reviewed = null;
        });
      });
    },
    click(action) {
      const [, verb, id] = /^personal-adaptive-(propose|infer|edit|toggle|remove|evidence|revoke)-(.+)$/u.exec(action) ?? [];
      if (verb === "edit") return requestLocally(async (publish) => publish(() => { edit = id; }));
      return requestLocally(async (publish) => {
        if (verb === "evidence" || verb === "revoke") {
          const [inferenceId, source] = id.split("/");
          const item = profile?.profile.find((row) => row.id === inferenceId);
          if (!item) return;
          if (verb === "revoke" && !confirm(t("استفادهٔ تطبیقی از این منبع در مهارت‌ها و استنباط‌های وابسته قطع می‌شود. ادامه می‌دهید؟",
            "Revoke adaptive use of this source in dependent skills and inferences?"))) return;
          const next = await api("personal-skills", { operation: verb === "revoke" ? "profile-revoke-source" : "profile-evidence",
            id: inferenceId, projectId: scope, ...(verb === "revoke" && { expected: item.updated, index: Number(source) }) });
          publish(() => {
            reviewed = { id: inferenceId, evidence: next.evidence };
            if (verb === "revoke") {
              profile = next;
              proposals = recommendations = edit = null;
              sourceRevoked();
            }
          });
          return;
        }
        if (verb === "propose" || verb === "infer") {
          const item = proposals?.find((row) => row.id === id);
          if (!item) return;
          const body = { operation: verb, projectId: scope, request, sources: sourceKinds, proposal: id,
            id: item.related?.id, expected: item.related?.version };
          if (verb === "propose") {
            await change(body, publish);
            publish(() => { proposals = null; });
          } else {
            const next = await api("personal-skills", body);
            publish(() => { profile = next; });
          }
        } else {
          const item = profile?.profile.find((row) => row.id === id);
          if (!item) return;
          const next = await api("personal-skills", { operation: "profile-change", projectId: scope, action: verb,
            id, expected: item.updated, enabled: !item.enabled });
          publish(() => { profile = next; edit = reviewed = null; });
        }
      });
    },
  };
}
