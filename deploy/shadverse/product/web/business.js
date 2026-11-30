import { businessIntent, currencies, currencyDigits, kinds, metrics, sources } from "../business-shared.mjs";

export function createBusinessUI({ api, t, safe, button, render, title, user, active, onAuth }) {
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
  function view() {
    const map = labels(), views = widgets(), sourceMap = sourceNames();
    const disabled = busy ? "disabled" : "";
    const picker = organizations.length ? select("org",t("سازمان خصوصی","Private organization"),
      organizations.map(item => option(item.id,item.name,org)).join("")) : "";
    const formPicker = `<div class="controls" id="business-pick">${picker}
      ${select("period",t("دورهٔ گزارش (UTC)","Report period (UTC)"),options(periods(),period))}
      ${button("business-refresh",t("به‌روزرسانی","Refresh"),"outline",busy)}</div>`;
    const creation = `<details ${organizations.length ? "" : "open"}>
      <summary>${t("افزودن کسب‌وکار یا سازمان","Add a business or organization")}</summary>
      ${form("create", text("name",t("نام","Name")) + select("currency",t("ارز","Currency"),
        currencies.map(code => option(code,code)).join("")),t("ایجاد سازمان","Create organization"))}</details>`;
    const intro = `<section class="surface stack" id="${id}" aria-busy="${busy}">
      <p>${t("گزارش محلی بر پایهٔ دادهٔ ثبت‌شدهٔ شما؛ بدون استنتاج هوش مصنوعی.","Local reporting on your recorded data. No AI inference.")}</p>
      ${formPicker}${creation}<p role="status">${safe(error)}</p>
      ${!report && !busy ? `<p>${t("برای شروع، یک سازمان خصوصی انتخاب یا ایجاد کنید.","Choose or create a private organization to begin.")}</p>` : ""}
      </section>`;
    if (!report || report.organization.id !== org) return title("business") + intro;
    const r = report, current = r.totals, previous = r.previous, selected = r.organization.widgets;
    const query = new URLSearchParams({org,period});
    if (snapshot) query.set("snapshot",snapshot);
    const trend = r.trend.slice(-14).reverse();
    const max = Math.max(1,...trend.map(item => Math.max(item.income,item.expense)));
    const table = `<section class="surface stack"><h2>${t("گزارش مالی و عملیاتی","Financial and operational report")}</h2>
      <p><bdi>${safe(r.organization.name)}</bdi> · <bdi>${safe(r.organization.currency)}</bdi></p>
      <p>${t("دورهٔ کنونی","Current period")} <bdi dir="ltr">${r.period.from}&nbsp;/&nbsp;${r.period.to}</bdi></p>
      <p>${t("دورهٔ پیشین","Previous period")} <bdi dir="ltr">${r.period.previousFrom}&nbsp;/&nbsp;${r.period.previousTo}</bdi></p>
      <div class="nexus-table-scroll"><table class="nexus-account-table"><thead><tr><th scope="col">${t("شاخص","Metric")}</th><th scope="col">${t("کنونی","Current")}</th><th scope="col">${t("پیشین","Previous")}</th></tr></thead><tbody>
      ${metrics.map(kind => `<tr><th scope="row">${map[kind]}</th><td><bdi>${size(current[kind],kind)}</bdi></td><td><bdi>${size(previous[kind],kind)}</bdi></td></tr>`).join("")}
      </tbody></table></div>
      ${selected.includes("financial") ? `<h3>${views.financial}</h3><div class="stack">${trend.map(row => `<div class="work-row"><bdi>${row.date}</bdi>
        <label>${map.income} <bdi>${size(row.income,"income")}</bdi> <progress max="${max}" value="${row.income}"></progress></label>
        <label>${map.expense} <bdi>${size(row.expense,"expense")}</bdi> <progress max="${max}" value="${row.expense}"></progress></label></div>`).join("")}</div>` : ""}
      ${selected.includes("activity") ? `<h3>${views.activity}</h3>${trend.filter(row => row.activity).map(row => `<p><bdi>${row.date} · ${size(row.activity,"activity")}</bdi></p>`).join("")}` : ""}
      ${selected.includes("projects") ? `<h3>${views.projects}</h3>${r.projects.map(row => `<p><bdi>${safe(row.name)} · ${row.completed} / ${row.tasks}</bdi></p>`).join("")}` : ""}
      ${r.signals.length ? `<p class="notice">${t("هزینه نسبت به دورهٔ قبل دست‌کم ۵۰٪ افزایش یافته است. ردیف‌های هزینه را بازبینی کنید.","Expenses rose at least 50% versus the preceding period. Review the expense entries.")}</p>` : ""}
      ${r.targets.map(row => `<p><bdi>${safe(row.name)}</bdi> · ${map[row.metric]} · <bdi>${size(row.actual,row.metric)} / ${size(row.goal,row.metric)}</bdi>
        ${row.ceiling ? t("سقف","Ceiling") : t("حداقل","Minimum")} · ${row.breached ? t("خارج از هدف","Outside target") : t("در محدودهٔ هدف","Within target")}</p>`).join("")}
      <div class="controls">${(formats?.export ?? []).map(format => `<a class="outline" href="/api/business?${safe(query.toString())}&amp;format=${format}">${format.toUpperCase()}</a>`).join("")}</div>
      </section>`;
    const history = `<section class="surface stack"><h2>${t("تاریخچه و زمان‌بندی","History and scheduling")}</h2>
      ${select("snapshot",t("نسخهٔ گزارش","Report snapshot"),option("",t("گزارش جاری","Current report"),snapshot)+
        (r.history ?? []).map(row=>option(row.id,time(row.recorded),snapshot)).join(""))}
      ${r.schedule ? `<p><bdi>${time(r.schedule.due)}</bdi></p>` : ""}
      ${form("save","",t("ذخیرهٔ گزارش جاری","Save current report"))}
      ${formats?.schedule ? form("schedule",select("period",t("تناوب","Cadence"),options(periods(),period)),t("زمان‌بندی گزارش محلی","Schedule local report")) : `<p>${t("زمان‌بندی در طرح فعلی فعال نیست.","Scheduling is unavailable in the current plan.")}</p>`}
      ${r.schedule ? button("business-cancel-schedule",t("لغو زمان‌بندی","Cancel schedule")) : ""}
      </section>`;
    if (snapshot) return title("business") + intro + table + history;
    const projects = form("project",select("project",t("پیوند پروژه","Project link"),
      option("",t("بدون پروژه","No project"),r.organization.project) + (r.availableProjects ?? []).map(row => option(row.id,row.name,r.organization.project)).join("")),
      t("ذخیرهٔ پیوند","Save link"));
    const records = `<section class="surface stack"><h2>${t("ثبت و منابع داده","Entries and data sources")}</h2>
      ${form("entry", select("kind",t("نوع","Type"),kinds.map(kind=>option(kind,map[kind])).join("")) +
        text("date",t("تاریخ (YYYY-MM-DD)","Date (YYYY-MM-DD)"),10) + text("amount",t("مبلغ یا دقیقه","Amount or minutes"),14) +
        text("title",t("شرح","Description"),160),t("ثبت دستی","Add entry"))}
      ${r.entries.slice(0,100).map(row => `<div class="work-row"><bdi>${row.date} · ${map[row.kind]} · ${size(row.minor,row.kind)} · ${safe(row.title)} · ${sourceMap[row.source]}</bdi>
        ${!row.settled && ["receivable","payable"].includes(row.kind) ? button("business-settle-"+row.id,t("ثبت تسویه","Mark settled"),"outline",busy) : ""}</div>`).join("")}
      <details><summary>${t("ورود فایل مجاز و وضعیت منابع","Authorized file import and source status")}</summary>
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
      </details></section>`;
    const settings = `<section class="surface stack"><h2>${t("شاخص‌ها و ابزارک‌ها","KPIs and widgets")}</h2>
      ${form("kpi",text("name",t("نام شاخص","KPI label")) + select("metric",t("سنجه","Metric"),options(map)) +
        text("goal",t("هدف در واحد خرد ارز یا تعداد","Target in currency minor units or count"),13),t("افزودن شاخص","Add target"))}
      ${form("widgets",Object.entries(views).map(([key,caption])=>`<label><input type="checkbox" name="widgets" value="${key}" ${selected.includes(key) ? "checked" : ""}> ${caption}</label>`).join(""),
        t("ذخیرهٔ ابزارک‌ها","Save widgets"))}
      ${projects}
      ${button("business-memory",t("ذخیرهٔ خلاصه در حافظهٔ خصوصی","Save summary to private memory"),"outline",busy)}
      ${button("business-approved-skills",t("دیدن مهارت‌های تأییدشدهٔ من","Show my approved skills"),"outline",busy)}
      ${approved.map(skill=>`<p><bdi>${safe(skill.title)}</bdi> · ${t("تأییدشده","Approved")}</p>`).join("")}
      </section>`;
    return title("business") + intro + table + records + settings + history;
  }
  return {
    view, load,
    clear() { epoch++; organizations=[]; org=""; period="month"; report=null; snapshot=""; formats=null; error=""; busy=false; approved=[]; },
    intent(text) {
      const requested = businessIntent(text);
      if (!requested) return false;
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
