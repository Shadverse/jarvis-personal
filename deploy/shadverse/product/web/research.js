export function createResearchUI({
  api,
  active,
  available,
  historyAllowed,
  button,
  onAuth,
  render,
  root,
  safe,
  t,
}) {
  let query = "",
    sources = [],
    details = new Map(),
    checkedAt = null,
    feedback = "",
    controller = null,
    history = null,
    projects = [],
    projectId = "",
    expiresAt = null,
    retry = null,
    epoch = 0;
  function close() {
    epoch++;
    controller?.abort();
    controller = null;
    query = "";
    history = null;
    projects = [];
    projectId = "";
    retry = expiresAt = null;
    sources = [];
    details.clear();
    checkedAt = null;
    feedback = "";
  }
  function view() {
    const busy = controller !== null;
    const enabled = available();
    const fresh = expiresAt === null || Date.now() < expiresAt;
    return `<section class="surface stack research-workspace" aria-labelledby="research-title" aria-busy="${busy}">
      <h1 id="research-title">${t("پژوهش جارویس", "JARVIS Research")}</h1><div class="stack research-results">
      ${projects.length ? `<label>${t("پروژهٔ پژوهش", "Research project")} <select id="research-project" ${busy ? "disabled" : ""}>
        <option value="">${t("بدون پروژه", "No project")}</option>
        ${projects.map(({ id, name }) => `<option value="${safe(id)}" ${id === projectId ? "selected" : ""}>${safe(name)}</option>`).join("")}
        </select></label>` : ""}
      ${
        enabled
          ? `<label class="field"><input id="research-query" dir="auto" maxlength="300"
        value="${safe(query)}" aria-label="${t("عبارت جست‌وجو", "Search query")}"></label>
      <div class="controls">${button("research-search", t("جست‌وجوی وب", "Search the web"), "outline", busy)}
        ${busy ? button("research-stop", t("توقف", "Stop")) : ""}
        ${retry ? button("research-retry", t("تلاش دوباره", "Retry"), "outline", busy) : ""}</div>`
          : `<p>${t("جست‌وجوی بیرونی در انتظار مجوز است.", "External search is awaiting authorization.")}</p>`
      }
      ${checkedAt ? `<p class="sub">${t("موارد زیر یافته‌ها و گزیده‌های منابع هستند. تحلیل تولیدشده با هوش مصنوعی وجود ندارد.", "These are retrieved sources and excerpts. There is no AI-generated analysis.")}</p>` : ""}
      ${checkedAt ? `<p class="sub">${t("زمان بازیابی", "Retrieved")} · ${safe(new Date(checkedAt).toLocaleString())}</p>` : ""}
      ${sources
        .map((source, index) => {
          const read = details.get(source.id);
          return `<section class="stack research-source">
          <h3><bdi>${index + 1}. ${safe(read?.title ?? source.title)}</bdi></h3>
          <a href="${safe(source.url)}" target="_blank" rel="noopener noreferrer">${t("باز کردن منبع اصلی", "Open original source")} · <bdi>${safe(source.url)}</bdi></a>
          <p class="sub">${read?.verified ? t("دسترسی به همین نشانی تأیید شد", "Retrieval from this exact URL verified")
            + " · " + safe(new Date(read.checkedAt).toLocaleString()) : t("فهرست‌شده در جست‌وجو؛ صفحه هنوز خوانده نشده", "Listed by search; page not yet read")}</p>
          ${source.published ? `<p><bdi>${safe(source.published)}</bdi></p>` : ""}
          <p><bdi>${safe(read?.excerpt ?? source.excerpt)}</bdi></p>
          ${read?.truncated ? `<p>${t("خواندن صفحه محدود شده است.", "The page excerpt is truncated.")}</p>` : ""}
          ${read ? "" : button("research-read-" + source.id, t("خواندن صفحه", "Read page"), "outline", busy || !fresh)}
        </section>`;
        })
        .join("")}
      </div>${historyAllowed() ? `<section class="stack"><h2>${t("تاریخچهٔ خصوصی پژوهش", "Private research history")}</h2>
        <p class="sub">${t("تا ۲۵ جست‌وجوی اخیر و پیوندهای منابع برای ۳۰ روز نگه‌داری می‌شوند.",
          "Up to 25 recent searches and citation links are kept for 30 days.")}</p>
        <div class="controls">${button("research-history-load", t("بارگیری تاریخچه", "Load history"), "outline", busy)}
        ${history?.length ? button("research-history-clear", t("پاک کردن تاریخچه", "Clear history"), "outline", busy) : ""}</div>
        ${history?.length === 0 ? `<p>${t("تاریخچه خالی است.", "History is empty.")}</p>` : ""}
        ${history?.map(({ id, searched, query, citations, projectId: associated }) => `<section><h3><bdi>${safe(query)}</bdi></h3>
          <p><bdi>${safe(new Date(searched).toLocaleString())}${associated ? " · " + safe(projects.find(({ id }) => id === associated)?.name ?? t("پروژه", "Project")) : ""}</bdi></p>
          ${button("research-history-delete-" + id, t("حذف این جست‌وجو", "Delete this search"), "outline", busy)}<ul>${citations.map(({ url, title }) =>
            `<li><a href="${safe(url)}" target="_blank" rel="noopener noreferrer"><bdi>${safe(title)}</bdi></a></li>`).join("")}</ul></section>`).join("") ?? ""}
      </section>` : ""}
      <p role="status">${safe(feedback)}</p>
    </section>`;
  }
  async function handle(action) {
    if (action === "stop") {
      controller?.abort();
      controller = null;
      feedback = t("پژوهش لغو شد.", "Research canceled.");
      render();
      return;
    }
    if (controller) return;
    const remove = /^history-delete-([1-9][0-9]*)$/u.exec(action);
    if ((["history-load", "history-clear"].includes(action) || remove) && historyAllowed()) {
      if ((action === "history-clear" || remove) &&
          !confirm(remove ? t("این جست‌وجو پاک شود؟", "Delete this search?")
            : t("تاریخچهٔ خصوصی پژوهش پاک شود؟", "Clear your private research history?"))) return;
      const current = new AbortController();
      controller = current;
      feedback = "";
      render();
      try {
        if (remove || action === "history-clear") await api("research/history", remove
          ? { operation: "delete", id: Number(remove[1]) } : { operation: "clear" }, current.signal);
        const result = await api("research/history" + (projectId ? "?project=" + encodeURIComponent(projectId) : ""), undefined, current.signal);
        if (controller === current && active()) history = result.history;
      } catch (error) {
        if (controller !== current || !active()) return;
        if (error.message === "auth") return onAuth();
        feedback = t("تاریخچه در دسترس نیست.", "History is unavailable.");
      } finally {
        if (controller === current) {
          controller = null;
          if (active()) render();
        }
      }
      return;
    }
    if (!available()) return;
    const previous = action === "retry" ? retry : null;
    if (action === "retry" && !previous) return;
    const id = previous?.id ?? (action.startsWith("read-") ? action.slice(5) : null);
    const operation = previous?.operation ?? (action === "search" ? "search" : "read");
    const message = previous?.query ?? query.trim();
    const request = operation === "search" ? { operation, query: message, ...(projectId ? { projectId } : {}) } : { operation, id };
    retry = null;
    if (operation === "search" && !message) {
      root.querySelector("#research-query")?.focus();
      return;
    }
    if (operation === "read" && !sources.some((item) => item.id === id)) return;
    const current = new AbortController();
    controller = current;
    feedback = "";
    if (operation === "search") {
      sources = [];
      details.clear();
      checkedAt = expiresAt = null;
    }
    render();
    try {
      const result = await api(
        "research",
        request,
        current.signal,
      );
      if (controller !== current || !active()) return;
      if (operation === "search") {
        history = null;
        sources = result.sources;
        checkedAt = result.checkedAt;
        expiresAt = result.expiresAt;
        details.clear();
        if (!sources.length) feedback = t("منبعی پیدا نشد.", "No sources found.");
      } else details.set(id, result.source);
    } catch (error) {
      if (controller !== current || !active()) return;
      if (error.message === "auth") return onAuth();
      if (error.message === "research_source")
        feedback = t(
          "مهلت منابع پایان یافته است. دوباره جست‌وجو کنید.",
          "Sources expired. Search again.",
        );
      else if (error.message === "research_timeout") {
        retry = request;
        feedback = t("مهلت پاسخ پژوهش پایان یافت.", "The research request timed out.");
      } else if (["research_failed", "research_source_unavailable", "busy"].includes(error.message)) {
        retry = request;
        feedback = t("دریافت از نشانی منبع ممکن نشد.", "The source could not be retrieved from its original URL.");
      } else if (["limit", "research_quota"].includes(error.message))
        feedback = t("سهمیهٔ پژوهش پر شده است.", "The research quota has been reached.");
      else feedback = t("مسیر پژوهش در دسترس نیست.", "The research route is unavailable.");
    } finally {
      if (controller === current) {
        controller = null;
        if (active()) render();
      }
    }
  }
  return {
    close,
    view,
    handle,
    async loadProjects() {
      const visit = epoch;
      const { projects: current } = await api("actions").catch(() => ({}));
      if (!active() || !current || visit !== epoch) return;
      projects = current;
      render();
    },
    selectProject(id) {
      if (controller) return;
      if (id && !projects.some((project) => project.id === id)) return;
      projectId = id;
      history = retry = null;
      render();
    },
    input(value) {
      query = value;
      retry = null;
      root.querySelector('[data-action="research-retry"]')?.remove();
    },
  };
}
