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

export function createAdaptiveUI({ t, safe, button, api, withRequest, change, projects }) {
  let generation = 0;
  let request = "", scope = null, sourceKinds = [], proposals, recommendations, profile, edit;
  const words = ([fa, en]) => t(fa, en);
  const profileRequest = (projectId) => api("personal-skills", { operation: "profile", projectId });
  function clear() {
    generation++;
    request = ""; scope = null; sourceKinds = []; proposals = recommendations = profile = edit = null;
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
  function view() {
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
        ${row.related ? `<span><bdi>${safe(row.related.title)}</bdi> · ${row.duplicate
          ? t("شواهد تکراری", "Duplicate evidence") : t("نامزد بهبود", "Improvement candidate")}
          ${row.related.outcome ? " · " + words(outcomeNames[row.related.outcome]) : ""}</span>` : ""}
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
        <div class="controls">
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
          publish(() => { profile = next; edit = null; });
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
          edit = null;
        });
      });
    },
    click(action) {
      const [, verb, id] = /^personal-adaptive-(propose|infer|edit|toggle|remove)-(.+)$/u.exec(action) ?? [];
      if (verb === "edit") return requestLocally(async (publish) => publish(() => { edit = id; }));
      return requestLocally(async (publish) => {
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
          publish(() => { profile = next; edit = null; });
        }
      });
    },
  };
}
