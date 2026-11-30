import { businessCrystal, businessIcon } from "./business-crystal.js";
import { businessIntent, currencies, currencyDigits, kinds, metrics, sources } from "../business-shared.mjs";

export function createBusinessUI({ api, t, safe, button, render, title, command, user, active, onAuth }) {
  let organizations = [], org = "", period = "month", report, snapshot = "", formats, error = "", busy = false, epoch = 0, approved = [];
  const labels = () => ({
    income: t("درآمد","Income"), expense: t("هزینه","Expense"), profit: t("سود نقدی","Cash net"),
    receivable: t("مطالبات باز","Receivables"), payable: t("بدهی باز","Payables"),
    activity: t("دقایق فعالیت","Activity minutes"), tasks: t("وظایف","Tasks"), completed: t("تکمیل‌شده","Completed"),
  });
  const periods = () => ({ day:t("روزانه","Daily"), week:t("هفتگی","Weekly"), month:t("ماهانه","Monthly"), year:t("سالانه","Annual") });
  const sourceNames = () => ({
    manual:t("ثبت دستی","Manual"), spreadsheet:t("صفحه‌گسترده","Spreadsheet"), email:t("ایمیل","Email"),
    social:t("رسانهٔ اجتماعی","Social media"), accounting:t("حسابداری","Accounting"), crm:"CRM",
    application:t("برنامهٔ تجاری","Business application"), rest:"REST", webhook:"Webhook",
  });
  const widgets = () => ({ financial:t("روند مالی","Financial trend"), projects:t("پروژه","Project"), activity:t("فعالیت روزانه","Daily activity") });
  const option = (id, caption, selected) => `<option value="${safe(id)}" ${id === selected ? "selected" : ""}>${safe(caption)}</option>`;
  const options = (map, selected) => Object.entries(map).map(([id,caption]) => option(id,caption,selected)).join("");
  const time = (value) => new Date(value).toISOString().slice(0,16).replace("T"," ") + " UTC";
  const id = "business-center";
  const currencyName = (currency) => currency === "IRR" ? t("ریال ایران","Iranian rial") : currency;
  const quickKinds = ["income","expense","receivable","payable"];
  function size(value, kind) {
    if (value == null) return "—";
    const money = !["completed","tasks","activity"].includes(kind);
    const digits = money ? currencyDigits[report.organization.currency] : 0;
    return new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits:digits }).format(value / 10 ** digits);
  }
  async function load(change) {
    if (!active() || !user()) return;
    const current = ++epoch, requester = user();
    const valid = () => current === epoch && active() && user() === requester;
    busy = true;
    error = "";
    render();
    try {
      if (change) {
        const changed = await api("business",change);
        if (!valid()) return;
        if (change.operation === "create") org = changed.id;
        if (change.operation === "entry") error = t("ثبت شد. گزارش به‌روز شد.","Entry saved. Report refreshed.");
        snapshot = "";
      }
      const list = await api("business");
      if (!valid()) return;
      organizations = list.organizations ?? [];
      formats = list.formats;
      if (!organizations.some(item => item.id === org)) org = organizations[0]?.id ?? "";
      if (org) {
        const query = new URLSearchParams({ org,period });
        if (snapshot) query.set("snapshot",snapshot);
        const next = await api("business?" + query);
        if (valid()) report = next;
      } else report = null;
    } catch (cause) {
      if (!valid()) return;
      if (cause.message === "auth") return onAuth();
      error = change?.operation === "import"
        ? sourceNames()[change.source] + " · " + t("ورود ناموفق بود. قالب و ردیف‌های فایل را بررسی کنید.","Import failed. Check the file format and rows.")
        : t("انجام درخواست ممکن نشد. داده و قالب ورودی را بررسی کنید.","The request failed. Check the data and input format.");
    } finally {
      if (valid()) { busy = false; render(); }
    }
  }
  const form = (operation, contents, caption) => `<form class="stack" data-business-operation="${operation}">${contents}
    <button type="submit" class="outline" ${busy ? "disabled" : ""}>${caption}</button></form>`;
  const text = (name, caption, limit = 120) => `<label>${caption}<input name="${name}" maxlength="${limit}" required dir="auto"></label>`;
  const select = (name, caption, items) => `<label>${caption}<select name="${name}">${items}</select></label>`;
  const glyphs = { income:"coins", expense:"wallet", profit:"bars", receivable:"papers", payable:"balance",
    reports:"bars", ledger:"coins", projects:"projects", tasks:"tasks", sources:"link", alerts:"alerts" };
  const heading = (symbol, label) => `<h2>${businessIcon(glyphs[symbol])}${label}</h2>`;
  const empty = (fa, en) => `<p class="business-empty">${t(fa,en)}</p>`;
  const panel = (name, label, body) => `<details id="business-${name}" class="business-glass business-detail" data-business-panel>
    <summary>${businessIcon(glyphs[name] ?? "papers")}${label}</summary><div class="business-detail-content stack">${body}</div></details>`;
  function chart(rows, period, map) {
    if (!rows.some(row => row.income || row.expense)) return empty("برای این دوره دادهٔ مالی ثبت نشده است.","No financial data was recorded for this period.");
    const max = Math.max(...rows.map(row => Math.max(row.income,row.expense)));
    const span = Math.max(1,period.end - period.start - 86_400_000);
    const data = rows.map(row => ({
      ...row, x: 12 + Math.min(1,Math.max(0,(Date.parse(row.date) - period.start) / span)) * 596,
    }));
    const series = ["income","expense"].map(key => {
      const points = data.map(row => ({ x:Number(row.x.toFixed(2)), y:Number((128 - row[key] / max * 114).toFixed(2)) }));
      const first = points[0], last = points.at(-1);
      // Horizontal tangents keep the curve between neighboring measured values.
      let path = `M${first.x},${first.y}`;
      for (let i = 1; i < points.length; i++) {
        const from = points[i-1], to = points[i];
        const middle = (from.x + to.x) / 2;
        path += ` C${middle},${from.y} ${middle},${to.y} ${to.x},${to.y}`;
      }
      const area = `${path} L${last.x},128 L${first.x},128 Z`;
      return `<path fill="url(#business-chart-${key})" d="${area}"/>
        <path fill="url(#business-chart-prisms)" d="${area}"/>
        <path class="business-chart-halo business-chart-${key}" d="${path}"/>
        <path class="business-chart-line business-chart-${key}" d="${path}"/>
        ${points.length <= 32 ? points.map(({x,y}) => `<circle class="business-chart-${key}" cx="${x}" cy="${y}" r="3"/>`).join("") : ""}`;
    });
    return `<figure class="business-chart">
      <svg viewBox="0 0 620 140" preserveAspectRatio="none" aria-hidden="true"><defs>
        <linearGradient id="business-chart-income" x2="0" y2="1"><stop stop-color="#60f5ff" stop-opacity=".84"/><stop offset=".37" stop-color="#008dff" stop-opacity=".44"/><stop offset="1" stop-color="#0789ff" stop-opacity=".03"/></linearGradient>
        <linearGradient id="business-chart-expense" x2="0" y2="1"><stop stop-color="#f0a4ff" stop-opacity=".84"/><stop offset=".36" stop-color="#922aff" stop-opacity=".48"/><stop offset="1" stop-color="#9646ff" stop-opacity=".03"/></linearGradient>
        <pattern id="business-chart-prisms" width="3" height="2" patternUnits="userSpaceOnUse"><path d="M0 0v2" stroke="#a2ebff" opacity=".16"/></pattern>
      </defs>${series.join("")}</svg>
      <figcaption><bdi>${period.from}</bdi><span class="business-chart-legend" dir="${document.documentElement.dir}">
        <span><i aria-hidden="true"></i>${map.income}</span><span class="expense"><i aria-hidden="true"></i>${map.expense}</span>
      </span><bdi>${period.to}</bdi></figcaption></figure>`;
  }
  function view() {
    const map = labels(), views = widgets(), sourceMap = sourceNames();
    const picker = organizations.length ? select("org",t("سازمان خصوصی","Private organization"),
      organizations.map(item => option(item.id,item.name,org)).join("")) : "";
    const formPicker = `<div class="controls" id="business-pick">${picker}
      ${select("period",t("دورهٔ گزارش (UTC)","Report period (UTC)"),options(periods(),period))}
      ${button("business-refresh",t("به‌روزرسانی","Refresh"),"outline",busy)}</div>`;
    const creation = `<details ${organizations.length ? "" : "open"}>
      <summary>${t("افزودن کسب‌وکار یا سازمان","Add a business or organization")}</summary>
      ${form("create", text("name",t("نام","Name")) + select("currency",t("ارز","Currency"),
        currencies.map(code => option(code,code)).join("")),t("ایجاد سازمان","Create organization"))}</details>`;
    const organization = organizations.find(item => item.id === org);
    const intro = `<section id="${id}" aria-busy="${busy}">
      <details class="business-context business-glass" id="business-context" data-business-panel ${formats && !organizations.length && !busy ? "open" : ""}>
        <summary>${businessIcon("papers")}<span>${organization ? safe(organization.name) : t("سازمان و دوره","Organization and period")}</span>
          <span>${periods()[period]}</span></summary>
        <div class="business-filter">${formPicker}${creation}</div>
      </details>
      <p class="business-feedback" role="status">${safe(error)}</p>
      ${!report && formats && !busy && !organizations.length ? `<p class="business-feedback">${t("برای شروع، یک سازمان خصوصی ایجاد کنید.","Create a private organization to begin.")}</p>` : ""}
      </section>`;
    const layout = (body, tools = "") => `${businessCrystal()}<header class="business-heading">${title("business")}${intro}</header>
      <div class="business-dashboard">${command()}<div class="business-board">${body}</div>
        ${tools ? `<div class="business-tools">${tools}</div>` : ""}</div>`;
    if (!report || report.organization.id !== org) return layout("");
    const r = report, current = r.totals, previous = r.previous, selected = r.organization.widgets;
    const query = new URLSearchParams({org,period});
    if (snapshot) query.set("snapshot",snapshot);
    const dock = `<div class="business-dock" aria-label="${t("میانبرهای گزارش","Report shortcuts")}">${[
      ["reports",t("گزارش‌ها","Reports")], ["ledger",t("مالی","Finance")], ["projects",t("پروژه‌ها","Projects")],
      ["tasks",t("وظایف","Tasks")], ["sources",t("منابع","Sources")],
    ].filter(([key]) => !snapshot || key === "reports" || key === "tasks").map(([key,caption]) => {
      const artwork = businessIcon(glyphs[key]) + `<span>${caption}</span>`;
      return button(key === "projects" ? "tab-projects" : "business-jump-"+key, artwork, "business-glass business-dock-key");
    }).join("")}</div>`;
    const metricsStrip = `<div class="business-metrics">${["income","expense","profit","receivable","payable"].map(key =>
      `<article class="business-glass business-metric" data-metric="${key}"><h3>${businessIcon(glyphs[key])}${map[key]}</h3>
      <strong><bdi>${size(current[key],key)}</bdi></strong><bdi>${safe(currencyName(r.organization.currency))}</bdi></article>`).join("")}</div>`;
    const ratio = previous.income > 0 ? (current.income - previous.income) / previous.income * 100 : null;
    const comparison = ratio === null ? "—" : new Intl.NumberFormat(document.documentElement.lang, {
      style:"percent", maximumFractionDigits:1, signDisplay:"exceptZero",
    }).format(ratio / 100);
    const performance = selected.includes("financial") ? `<section class="business-glass business-performance">
      <div class="business-ring"><strong><bdi>${comparison}</bdi></strong><span>${t("تغییر درآمد","Income change")}</span></div>
      <div>${heading("reports",t("عملکرد مالی","Financial performance"))}
        <p>${ratio === null ? t("دورهٔ پیشین مبنای درآمد ندارد.","No income baseline in the previous period.")
          : t("در مقایسه با دورهٔ پیشین","Compared with the previous period")}</p>
        ${chart(r.trend,r.period,map)}</div></section>` : "";
    const operational = `<div class="business-operational">
      <section id="business-tasks" class="business-glass business-summary" tabindex="-1">${heading("tasks",t("پروژه و وظایف","Project and tasks"))}
        ${selected.includes("projects") && r.projects.length
          ? r.projects.map(row => `<p><bdi>${safe(row.name)}</bdi></p><progress max="${Math.max(1,row.tasks)}" value="${row.completed}" aria-label="${map.completed}"></progress><p>${map.completed} · <bdi>${size(row.completed,"completed")} / ${size(row.tasks,"tasks")}</bdi></p>`).join("")
          : empty("پروژه‌ای برای نمایش در ابزارک انتخاب نشده است.","No project selected for this widget.")}
        ${button("tab-projects",t("باز کردن پروژه‌ها","Open projects"),"outline")}</section>
      <section class="business-glass business-summary">${heading("ledger",t("فعالیت‌های اخیر","Recent activity"))}
        ${selected.includes("activity") && r.entries.length ? `<ul>${r.entries.slice(0,3).map(row =>
          `<li>${businessIcon("papers")}<bdi>${safe(row.title)}</bdi><span>${map[row.kind]}</span></li>`).join("")}</ul>`
          : empty("فعالیتی برای نمایش در ابزارک وجود ندارد.","No activity to show in this widget.")}</section>
      <section class="business-glass business-summary">${heading("alerts",t("هشدارها و شاخص‌ها","Alerts and KPIs"))}
        ${r.signals.length ? `<p>${t("هزینه نسبت به دورهٔ پیشین دست‌کم ۵۰٪ افزایش یافته است.","Expenses rose at least 50% over the previous period.")}</p>` : ""}
        ${r.targets.length ? `<ul>${r.targets.slice(0,4).map(row => `<li><bdi>${safe(row.name)}</bdi>
          <span>${row.breached ? t("خارج از هدف","Outside target") : t("در محدودهٔ هدف","Within target")}</span></li>`).join("")}</ul>` : ""}
        ${!r.signals.length && !r.targets.length ? empty("هشدار یا شاخصی برای این دوره ثبت نشده است.","No alerts or KPIs recorded for this period.") : ""}</section>
      </div>`;
    const table = panel("reports",t("گزارش مالی و عملیاتی","Financial and operational report"),`
      <h2>${t("گزارش مالی و عملیاتی","Financial and operational report")}</h2>
      <p>${t("تحلیل محلی بر اساس داده‌های ثبت‌شدهٔ سازمان.","Local analysis of this organization’s recorded data.")}</p>
      <p><bdi>${safe(r.organization.name)}</bdi> · <bdi>${safe(r.organization.currency)}</bdi></p>
      <p>${t("دورهٔ کنونی","Current period")} <bdi dir="ltr">${r.period.from}&nbsp;/&nbsp;${r.period.to}</bdi></p>
      <p>${t("دورهٔ پیشین","Previous period")} <bdi dir="ltr">${r.period.previousFrom}&nbsp;/&nbsp;${r.period.previousTo}</bdi></p>
      <div class="nexus-table-scroll"><table class="nexus-account-table"><thead><tr><th scope="col">${t("شاخص","Metric")}</th><th scope="col">${t("کنونی","Current")}</th><th scope="col">${t("پیشین","Previous")}</th></tr></thead><tbody>
      ${metrics.map(kind => `<tr><th scope="row">${map[kind]}</th><td><bdi>${size(current[kind],kind)}</bdi></td><td><bdi>${size(previous[kind],kind)}</bdi></td></tr>`).join("")}</tbody></table></div>
      ${selected.includes("financial") || selected.includes("activity") ? `<div class="nexus-table-scroll"><table class="nexus-account-table">
        <caption>${t("روند روزانه","Daily trend")}</caption><thead><tr><th>${t("تاریخ","Date")}</th>
        ${["income","expense","activity"].map(key=>`<th>${map[key]}</th>`).join("")}</tr></thead><tbody>
        ${r.trend.map(row=>`<tr><th scope="row">${row.date}</th>${["income","expense","activity"].map(key=>`<td><bdi>${size(row[key],key)}</bdi></td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}
      <div class="controls">${(formats?.export ?? []).map(format => `<a class="outline" href="/api/business?${safe(query.toString())}&amp;format=${format}">${format.toUpperCase()}</a>`).join("")}</div>`);
    const history = panel("history",t("تاریخچه و زمان‌بندی","History and scheduling"),`
      ${select("snapshot",t("نسخهٔ گزارش","Report snapshot"),option("",t("گزارش جاری","Current report"),snapshot)+
        (r.history ?? []).map(row=>option(row.id,time(row.recorded),snapshot)).join(""))}
      ${r.schedule ? `<p><bdi>${time(r.schedule.due)}</bdi></p>` : ""}
      ${form("save","",t("ذخیرهٔ گزارش جاری","Save current report"))}
      ${formats?.schedule ? form("schedule",select("period",t("تناوب","Cadence"),options(periods(),period)),t("زمان‌بندی گزارش محلی","Schedule local report")) : `<p>${t("زمان‌بندی در طرح فعلی فعال نیست.","Scheduling is unavailable in the current plan.")}</p>`}
      ${r.schedule ? button("business-cancel-schedule",t("لغو زمان‌بندی","Cancel schedule")) : ""}`);
    const overview = dock + `<div class="business-overview">${metricsStrip}${performance}</div>` + operational;
    if (snapshot) return layout(overview, table + history);
    const projects = form("project",select("project",t("پیوند پروژه","Project link"),
      option("",t("بدون پروژه","No project"),r.organization.project) + (r.availableProjects ?? []).map(row => option(row.id,row.name,r.organization.project)).join("")),
      t("ذخیرهٔ پیوند","Save link"));
    const quick = `<section class="business-glass business-quick">
      <h2>${t("ثبت سریع","Quick entry")}</h2><div class="business-quick-actions">
      ${quickKinds.map(kind => button("business-entry-"+kind, businessIcon(glyphs[kind]) +
         t("ثبت " + map[kind], "Record " + map[kind].toLowerCase()), "outline", busy)).join("")}</div>
      ${panel("ledger",t("ثبت دستی و مشاهدهٔ دفتر","Manual entry and ledger"),`
      ${form("entry", select("kind",t("نوع","Type"),kinds.map(kind=>option(kind,map[kind])).join("")) +
        `<label>${t("مبلغ یا دقیقه","Amount or minutes")}<input name="amount" inputmode="decimal" maxlength="14" dir="ltr" required></label>` +
        text("title",t("شرح","Description"),160) +
        `<details class="business-entry-date"><summary>${t("تاریخ تراکنش","Transaction date")}</summary>
        <label>${t("تاریخ","Date")}<input type="date" name="date" value="${new Date().toISOString().slice(0,10)}" required></label></details>` +
        (r.organization.currency === "IRR" ? `<p class="sub">${t("مبالغ به ریال است. هر تومان ۱۰ ریال است.","Amounts are in rials. One toman is ten rials.")}</p>` : ""),
        t("ثبت تراکنش","Save entry"))}
      <details id="business-ledger-entries" class="business-ledger-list" data-business-panel><summary>${t("تراکنش‌های این دوره","Entries in this period")}</summary>
      ${r.entries.slice(0,100).map(row => `<div class="work-row"><bdi>${row.date} · ${map[row.kind]} · ${size(row.minor,row.kind)} · ${safe(row.title)} · ${sourceMap[row.source]}</bdi>
        ${!row.settled && ["receivable","payable"].includes(row.kind) ? button("business-settle-"+row.id,t("ثبت تسویه","Mark settled"),"outline",busy) : ""}</div>`).join("")}
      </details>`)}
      </section>`;
    const sourcePanel = panel("sources",t("ورود فایل مجاز و وضعیت منابع","Authorized file import and source status"),`
      <p>${t("سرستون‌ها: date,kind,amount,title. دریافت فایل محلی است؛ حساب بیرونی متصل نیست.","Headers: date,kind,amount,title. File intake is local and no external account is connected.")}</p>
      ${form("import", select("source",t("منبع","Source"),sources.map(key=>option(key,sourceMap[key])).join(""))+
        `<label>${t("فایل خصوصی","Private file")}<input type="file" name="file" accept="${(formats?.import ?? ["csv"]).map(name=>"."+name).join(",")}" required></label>`+
        `<label><input type="checkbox" name="consent" required> ${t("مجاز به ورود این داده هستم.","I am authorized to import these records.")}</label>`,
        t("ورود فایل","Import file"))}
      <dl>${sources.map(key => {
        const imported = r.sources.find(row => row.source === key);
        return `<dt>${sourceMap[key]}</dt><dd>${imported
          ? t("ورود محلی","Local import") + " · " + `<bdi>${time(imported.lastSync)} · ${imported.imported}</bdi>`
          : t("بدون دادهٔ واردشده","No imported data")}</dd>`;
      }).join("")}</dl>
      `);
    const settings = panel("settings",t("شاخص‌ها و ابزارک‌ها","KPIs and widgets"),`
      ${r.targets.map(row => `<p><bdi>${safe(row.name)}</bdi> · ${map[row.metric]} · <bdi>${size(row.actual,row.metric)} / ${size(row.goal,row.metric)}</bdi>
        ${row.ceiling ? t("سقف","Ceiling") : t("حداقل","Minimum")} · ${row.breached ? t("خارج از هدف","Outside target") : t("در محدودهٔ هدف","Within target")}</p>`).join("")}
      ${form("kpi",text("name",t("نام شاخص","KPI label")) + select("metric",t("سنجه","Metric"),options(map)) +
        text("goal",t("هدف در واحد خرد ارز یا تعداد","Target in currency minor units or count"),13),t("افزودن شاخص","Add target"))}
      ${form("widgets",Object.entries(views).map(([key,caption])=>`<label><input type="checkbox" name="widgets" value="${key}" ${selected.includes(key) ? "checked" : ""}> ${caption}</label>`).join(""),
        t("ذخیرهٔ ابزارک‌ها","Save widgets"))}
      ${projects}
      ${button("business-memory",t("ذخیرهٔ خلاصه در حافظهٔ خصوصی","Save summary to private memory"),"outline",busy)}
      ${button("business-approved-skills",t("دیدن مهارت‌های تأییدشدهٔ من","Show my approved skills"),"outline",busy)}
      ${approved.map(skill=>`<p><bdi>${safe(skill.title)}</bdi> · ${t("تأییدشده","Approved")}</p>`).join("")}
      `);
    return layout(quick + overview, table + sourcePanel + settings + history);
  }
  return {
    view, load,
    clear() { epoch++; organizations=[]; org=""; period="month"; report=null; snapshot=""; formats=null; error=""; busy=false; approved=[]; },
    intent(text) {
      const requested = businessIntent(text);
      if (!requested) return false;
      if (requested !== period || snapshot) report = null;
      period = requested;
      snapshot = "";
      return true;
    },
    change(element) {
      if (element.name === "snapshot") snapshot = element.value;
      else if (!element.closest("#business-pick")) return;
      else if (element.name === "org") { org=element.value; snapshot=""; }
      else if (element.name === "period") { period=element.value; snapshot=""; }
      else return;
      report = null;
      void load();
    },
    click(action) {
      const kind = action.startsWith("business-entry-") ? action.slice(15) : null;
      if (quickKinds.includes(kind)) {
        const ledger = document.getElementById("business-ledger");
        const form = ledger?.querySelector('form[data-business-operation="entry"]');
        if (!form || busy) return;
        ledger.open = true;
        form.elements.kind.value = kind;
        form.elements.amount.focus({ preventScroll:true });
        form.scrollIntoView({ block:"center" });
        return;
      }
      if (action.startsWith("business-jump-")) {
        const target = document.getElementById("business-" + action.slice(14));
        if (!target) return;
        if (target instanceof HTMLDetailsElement) target.open = true;
        (target.querySelector("summary") ?? target).focus({ preventScroll:true });
        target.scrollIntoView({ block:"start" });
        return;
      }
      if (action === "business-refresh") return load();
      if (action === "business-approved-skills") {
        const requester = user(), revision = epoch;
        return api("personal-skills").then(result => {
          if (!active() || requester !== user() || revision !== epoch) return;
          approved = (result.skills ?? []).filter(skill => skill.approved === skill.latest && !skill.expired);
          render();
        }).catch(() => {});
      }
      if (action === "business-memory" && report && !busy) {
        const requester = user(), revision = epoch;
        const note = [report.organization.name, report.period.from + " / " + report.period.to,
          ...["income","expense","profit"].map(key => labels()[key] + " " + size(report.totals[key],key)),
          report.organization.currency].join(" · ").slice(0, 480);
        return api("memory", { operation:"add", kind:"note", text:note, contextAllowed:false, projectId:null }).then(() => {
          if (active() && requester === user() && revision === epoch) {
            error=t("خلاصه در حافظهٔ خصوصی ذخیره شد.","Summary saved to private memory.");
            render();
          }
        }).catch(() => {
          if (active() && requester === user() && revision === epoch) {
            error=t("ذخیرهٔ خلاصه ممکن نشد.","The summary could not be saved.");
            render();
          }
        });
      }
      if (action === "business-cancel-schedule") return load({operation:"cancel-schedule",org});
      if (action.startsWith("business-settle-")) return load({operation:"settle",org,id:action.slice(16)});
    },
    async submit(target) {
      if (busy) return;
      const fields = new FormData(target), operation = target.dataset.businessOperation;
      const body = { ...Object.fromEntries(fields), operation, org };
      if (operation === "import") {
        const file = fields.get("file");
        if (!fields.has("consent") || !file || file.size > 270_000) {
          error=t("فایل یا اجازهٔ ورود معتبر نیست.","The file or import consent is invalid.");
          render(); return;
        }
        const revision = epoch;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (epoch !== revision || !active()) return;
        body.content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
        body.format = file.name.split(".").at(-1).toLowerCase();
        delete body.file; delete body.consent;
      }
      if (operation === "kpi") body.goal = Number(body.goal);
      if (operation === "save") body.period = period;
      if (operation === "project") body.project = body.project || null;
      if (operation === "widgets") body.widgets = fields.getAll("widgets");
      return load(body);
    },
  };
}
