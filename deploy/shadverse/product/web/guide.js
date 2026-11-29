import { capabilities, guideAvailability, guideVersion } from "../capabilities.mjs";
import { plans } from "../entitlements.mjs";
import { localPersianVoice, persianRecognitionAvailable } from "./identity/persian-speech.js";

const onboardingKey = "jarvis.guide.quick-start.dismissed";
const normalize = (value) => value.normalize("NFKC").toLowerCase()
  .replace(/[يى]/gu, "ی").replace(/ك/gu, "ک").replace(/\u0640|\p{M}/gu, "")
  .replace(/[\u200c\u200d]/gu, " ").trim().replace(/\s+/gu, " ");
const voiceCapabilities = ["voice", "continuous"];

export function createGuideUI({ root, api, t, safe, button, render, active, signedIn }) {
  let snapshot, skills, speech, loading = false, failed = false, epoch = 0;
  let query = "", filter = "all", selected, step = 0;
  try { if (localStorage.getItem(onboardingKey) === "1") step = -1; } catch {}
  const copy = (id) => t(capabilities[id].fa, capabilities[id].en);
  const number = (value) => new Intl.NumberFormat(t("fa", "en")).format(value);
  function status(id) {
    if (!snapshot && signedIn() && !["public", "operator", "provider", "unavailable"].includes(capabilities[id].access))
      return "unknown";
    const state = (snapshot?.availability ?? guideAvailability())[id];
    if (id === "skills" && state === "local") {
      if (skills === null) return "unavailable";
      if (skills === undefined) return "unknown";
    }
    if (state !== "configured" || !voiceCapabilities.includes(id)) return state;
    if (speech === undefined) return "voice_check";
    return speech && localPersianVoice() ? "configured" : "device";
  }
  function statusLabel(state) {
    return {
      local: t("در دسترس در این محیط", "Available in this environment"),
      public: t("عمومی", "Public"),
      sign_in: t("نیازمند ورود", "Sign-in required"),
      configured: t("پیکربندی شده، پذیرش زنده در انتظار", "Configured, live acceptance pending"),
      voice_check: t("مسیر تنظیم شده، بررسی دستگاه و پذیرش زنده در انتظار", "Route configured, device and live acceptance pending"),
      device: t("نیازمند ورودی و صدای فارسی محلی", "On-device Persian recognition and voice required"),
      operator: t("فقط اپراتور", "Operator only"),
      provider: t("در انتظار ارائه‌دهندهٔ تأییدشده", "Approved provider pending"),
      permission: t("این حساب دسترسی ندارد", "Account permission required"),
      paused: t("متوقف توسط نگهبان", "Paused by Guardian"),
      plan: t("نیازمند پلن واجد شرایط", "Eligible plan required"),
      unavailable: t("در این محیط در دسترس نیست", "Unavailable in this environment"),
      unknown: t("وضعیت بررسی نشده", "Status unchecked"),
    }[state];
  }
  const actionAvailable = (id) => ["local", "configured", "voice_check", "device", "public"].includes(status(id));
  const authRequired = (id) => status(id) === "sign_in";
  const canAsk = () => status("chat") === "configured";
  function clear() {
    epoch++;
    snapshot = skills = speech = undefined;
    query = "";
    selected = undefined;
    filter = "all";
    loading = failed = false;
  }
  async function refresh(focusAction) {
    const checked = ++epoch;
    loading = true;
    failed = false;
    if (!snapshot) skills = undefined;
    if (active()) render();
    try {
      const result = await api("guide");
      if (checked !== epoch) return;
      // A session can expire while the Guide stays open.
      if (signedIn() && result.availability.projects === "sign_in") throw Error("auth");
      snapshot = result;
      const pending = [];
      if (result.availability.skills === "local") {
        pending.push(api("skills").then((inventory) => {
          if (checked === epoch) skills = inventory.available ? inventory.skills : null;
        }).catch(() => { if (checked === epoch) skills = null; }));
      }
      if (result.availability.voice === "configured") {
        pending.push(persianRecognitionAvailable().then((available) => {
          if (checked === epoch) speech = available;
        }).catch(() => { if (checked === epoch) speech = false; }));
      }
      await Promise.all(pending);
    } catch {
      if (checked !== epoch) return;
      snapshot = skills = speech = undefined;
      failed = true;
    } finally {
      if (checked === epoch) {
        loading = false;
        if (active()) {
          render();
          if (focusAction) root.querySelector(`[data-action="${focusAction}"]`)?.focus();
        }
      }
    }
  }
  function planComparison() {
    const size = (bytes) => `<bdi>${number(bytes / (1024 * 1024))} MiB</bdi>`;
    const items = [
      [t("پروژه", "Projects"), (p) => number(p.projects)],
      [t("یادداشت", "Notes"), (p) => number(p.notes)],
      [t("فایل", "Files"), (p) => number(p.files)],
      [t("فضای فایل", "File storage"), (p) => size(p.storageBytes)],
      [t("گردش‌کار", "Workflows"), (p) => p.workflows ? t("دارد", "Included") : "—"],
      [t("جلسات دستی", "Manual meetings"), (p) => p.meetings ? t("دارد", "Included") : "—"],
      [t("صوت هر جلسه", "Audio per meeting"), (p) => p.meetingAudioBytes ? size(p.meetingAudioBytes) : "—"],
      ...[
        t("صدای دستیار", "Assistant voice"), t("بینایی", "Vision"), t("پژوهش", "Research"),
        t("استودیو", "Studio"), t("رونویسی خودکار", "Automatic transcription"),
      ].map((label) => [label, () => t("غیرفعال", "Inactive")]),
    ];
    return `<section class="surface stack"><h2>${t("مقایسهٔ پلن مشتری", "Customer plan comparison")}</h2>
      <div class="plan-overview">${Object.entries(plans).map(([name, limits]) => `<div class="plan-tile">
        <h3 dir="ltr">${name[0].toUpperCase() + name.slice(1)}</h3>
        <p>${size(limits.storageBytes)} · ${t("فضای فایل", "file storage")}</p></div>`).join("")}</div>
      <p class="sub">${t("طرح‌ها آزمایشی هستند. برای فعال‌سازی یا تمدید، از کد اختصاصی حساب استفاده کنید.",
        "These are test plans. Use an account-bound code to activate or renew.")}</p>
      <div class="guide-table" dir="${t("rtl", "ltr")}"><table aria-label="${t("محدودیت پلن‌ها", "Plan limits")}">
      <thead><tr><th scope="col">${t("محدودیت", "Limit")}</th>
      ${Object.keys(plans).map((name) => `<th scope="col"><bdi>${name[0].toUpperCase() + name.slice(1)}</bdi></th>`).join("")}</tr></thead>
      <tbody>${items.map(([label, value]) => `<tr><th scope="row">${label}</th>
        ${Object.values(plans).map((plan) => `<td>${value(plan)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <dl class="plan-sources">
        <div><dt>${t("حساب شخصی هوش مصنوعی", "Personally connected AI account")}</dt>
        <dd>${t("حساب واجد شرایط، مسیر تأییدشده و محیط مستقل لازم است. سهمیه تابع همان مسیر است.",
          "Requires an eligible account, an approved route and an isolated runtime. Text quota follows the route.")}</dd></div>
        <div><dt>${t("اعتبار مدیریت‌شدهٔ شادوِرس", "SHADVERSE-managed AI credits")}</dt>
        <dd>${t("هنوز فعال نشده است. خرید آنلاین در دسترس نیست.", "Inactive. Online purchasing is unavailable.")}</dd></div>
      </dl></section>`;
  }
  function results() {
    const words = normalize(query).split(" ").filter(Boolean);
    const entries = Object.keys(capabilities).filter((id) => {
      const { fa, en } = capabilities[id];
      if (filter === "commands") {
        if (!fa[3] && !en[3]) return false;
        const text = normalize([id, fa[0], fa[3], en[0], en[3]].join(" "));
        return words.every((word) => text.includes(word));
      }
      const installed = id === "skills" && Array.isArray(skills)
        ? skills.flatMap(({ id: key, name, version }) => [key, name, version]) : [];
      return words.every((word) => normalize([id, ...fa, ...en, ...installed].join(" ")).includes(word));
    });
    return `<p class="sub" role="status">${number(entries.length)} ${t("نتیجه", "results")}</p>`
      + (entries.length ? `<ul class="guide-results">${entries.map((id) => {
        const [name, description, , example] = copy(id);
        return `<li><h3>${safe(name)}</h3><p class="sub">${safe(description)}</p>
        ${filter === "commands" && example ? `<p><bdi>${safe(example)}</bdi></p>` : ""}
        <p class="sub">${statusLabel(status(id))}</p>
        ${button("guide-select-" + id, t("راهنمای ", "How to use ") + safe(name))}</li>`;
      }).join("")}</ul>` : `<p>${t("قابلیتی پیدا نشد.", "No capabilities found.")}</p>`);
  }
  function detail() {
    if (!selected) return "";
    const [name, description, instructions, example] = copy(selected);
    const state = status(selected);
    const destination = capabilities[selected].destination;
    const launch = destination && destination !== "guide" && (authRequired(selected) || actionAvailable(selected));
    return `<section class="surface stack" aria-labelledby="guide-detail-title">
      <h2 id="guide-detail-title" tabindex="-1">${safe(name)}</h2><p>${safe(description)}</p>
      <p class="sub">${statusLabel(state)}</p><h3>${t("روش استفاده و پیش‌نیازها", "Instructions and prerequisites")}</h3>
      <p>${safe(instructions)}</p>
      ${example ? `<p>${t("نمونهٔ کاربرد", "Example")}: <bdi>${safe(example)}</bdi></p>` : ""}
      ${selected === "skills" && Array.isArray(skills) ? `<ul>${skills.map((item) => `<li><bdi>${safe(item.name)} · ${safe(item.version ?? "—")}</bdi> · ${({
        eligible: t("واجد شرایط در موجودی", "Inventory eligible"),
        disabled: t("غیرفعال", "Disabled"),
        restricted: t("محدود", "Restricted"),
        incompatible: t("ناسازگار", "Incompatible"),
        requirements_missing: t("پیش‌نیاز ناقص", "Requirements missing"),
      })[item.status] ?? statusLabel("unknown")}</li>`).join("")}</ul>` : ""}
      ${selected === "skills" && skills === null ? `<p class="sub">${t("فهرست مهارت‌ها در دسترس نیست.", "Skill inventory is unavailable.")}</p>` : ""}
      <div class="controls">${launch ? button("guide-try-" + selected, authRequired(selected)
        ? t("ورود برای استفاده", "Sign in to try") : t("باز کردن قابلیت", "Open capability"), "primary") : ""}
        ${canAsk() ? button("guide-ask-" + selected, t("از جارویس بپرسید", "Ask JARVIS")) : ""}
        ${button("guide-back", t("بازگشت به فهرست", "Back to catalog"))}</div>
      ${canAsk() ? `<p class="sub">${t("پرسش در پیش‌نویس باز می‌شود و برای ارسال تأیید شما لازم است.", "Opens a draft for you to review and send.")}</p>`
        : `<p class="sub">${t("برای پرسیدن از جارویس، حساب Creator و مسیر فارسی پیکربندی‌شده لازم است.", "Ask JARVIS requires an eligible Creator account and a configured Persian route.")}</p>`}
      </section>`;
  }
  function quickStart() {
    const ids = ["projects", "chat", "voice"];
    if (step < 0) return button("guide-restart", t("نمایش شروع سریع", "Show Quick Start"));
    const id = ids[step];
    return `<section class="surface stack"><h2>${t("شروع سریع", "Quick Start")}</h2>
      <p class="sub">${number(step + 1)} / ${number(ids.length)}</p><h3>${safe(copy(id)[0])}</h3>
      <p>${safe(copy(id)[2])}</p><div class="controls">
      ${button("guide-select-" + id, t("باز کردن راهنمای مرحله", "Open this tutorial"))}
      ${step > 0 ? button("guide-prev", t("قبلی", "Back")) : ""}
      ${button(step + 1 < ids.length ? "guide-next" : "guide-skip", step + 1 < ids.length ? t("بعدی", "Next") : t("پایان", "Done"))}
      ${step + 1 < ids.length ? button("guide-skip", t("رد کردن آموزش", "Skip onboarding")) : ""}</div></section>`;
  }
  function view() {
    const unit = (question, answer) => `<details><summary>${question}</summary><p>${answer}</p></details>`;
    return `<div class="stack guide"><div class="pagetitle"><h1 tabindex="-1" id="guide-title">${safe(copy("guide")[0])}</h1></div>
      ${detail()}${quickStart()}<section class="surface stack" aria-labelledby="guide-catalog-title">
      <h2 id="guide-catalog-title">${t("فهرست قابلیت‌ها و فرمان‌ها", "Capabilities and commands")}</h2>
      <label for="guide-search">${t("جست‌وجو به فارسی یا انگلیسی", "Search in Persian or English")}</label>
      <input type="search" id="guide-search" dir="auto" maxlength="120" value="${safe(query)}">
      <label for="guide-filter">${t("نمایش فهرست", "Show entries")}</label><select id="guide-filter">
        <option value="all">${t("همه", "All")}</option>
        <option value="commands"${filter === "commands" ? " selected" : ""}>${t("فرمان‌ها و نمونه‌های صوتی و متنی", "Voice and text commands and examples")}</option>
      </select><div id="guide-results">${results()}</div></section>${planComparison()}
      <section class="surface stack"><h2>${t("پرسش‌های رایج و رفع مشکل", "FAQ and troubleshooting")}</h2>
      ${unit(t("چرا دستیار صوتی آماده نیست؟", "Why is voice unavailable?"),
        t("بستهٔ بازشناسی fa-IR و صدای فارسی محلی، مجوز میکروفون و مسیر فارسی Creator را بررسی کنید. تب باید فعال بماند.",
          "Check the fa-IR recognition pack, local Persian voice, microphone permission and Creator route. Keep the tab in the foreground."))}
      ${unit(t("چرا جلسه یا گردش‌کار باز نمی‌شود؟", "Why can’t I open meetings or workflows?"),
        t("وضعیت حساب، پلن و جدول بالا را بررسی کنید. رونویسی خودکار نیازمند پذیرش جداگانه است.",
          "Check your account and the plan comparison above. Automatic transcription requires separate admission."))}
      ${unit(t("چطور دسترسی را بررسی یا پیام را متوقف کنم؟", "How do I check access or stop a request?"),
        t("وضعیت قابلیت را به‌روز کنید. دکمهٔ توقف در دستیار درخواست را لغو می‌کند. در صورت پایان نشست، دوباره از دروازهٔ فارسی وارد شوید.",
          "Refresh capability status. Use Stop in the assistant to cancel a turn. Sign in again through Persian Gate if your session expires."))}
      </section><section class="surface stack"><h2>${t("تازه‌ها و نسخه", "What's New and version")}</h2>
      <p><bdi>${safe(snapshot?.guideVersion ?? guideVersion)}</bdi> · ${t("فهرست تعاملی، فرمان‌ها، شروع سریع و وضعیت محیط", "Interactive catalog, commands, Quick Start and runtime status")}</p>
      <p class="sub">${t("کامیت ساخت محصول", "Product build commit")} · <bdi>${safe(snapshot?.sourceCommit ?? "—")}</bdi></p>
      ${snapshot?.preparedRelease ? `<p class="sub">${t("نسخهٔ آماده‌شده در مرکز به‌روزرسانی", "Update Center prepared version")} · <bdi>${safe(snapshot.preparedRelease.version)} · ${safe(snapshot.preparedRelease.sourceCommit)}</bdi></p>` : ""}
      <p class="sub" role="status">${loading ? t("در حال بررسی…", "Checking…") : failed
        ? t("بررسی وضعیت انجام نشد.", "Could not check status.") : ""}</p>
      ${button("guide-refresh", t("به‌روزرسانی وضعیت و نسخه‌ها", "Refresh status and versions"))}</section></div>`;
  }
  function change(id, value) {
    if (id === "guide-search") query = value;
    else if (id === "guide-filter") filter = value;
    else return;
    root.querySelector("#guide-results").innerHTML = results();
  }
  function click(action) {
    if (action === "guide-refresh") return void refresh(action);
    if (action.startsWith("guide-select-")) {
      const id = action.slice("guide-select-".length);
      if (!Object.hasOwn(capabilities, id)) return;
      selected = id;
    }
    else if (action === "guide-back") selected = undefined;
    else if (action === "guide-next") step = Math.min(step + 1, 2);
    else if (action === "guide-prev") step = Math.max(step - 1, 0);
    else if (action === "guide-restart") {
      step = 0;
      try { localStorage.removeItem(onboardingKey); } catch {}
    } else if (action === "guide-skip") {
      step = -1;
      try { localStorage.setItem(onboardingKey, "1"); } catch {}
    } else return;
    render();
    if (selected && action.startsWith("guide-select-")) root.querySelector("#guide-detail-title")?.focus();
    if (action === "guide-back") root.querySelector("#guide-search")?.focus();
    if (action === "guide-skip") root.querySelector('[data-action="guide-restart"]')?.focus();
    if (["guide-next", "guide-prev", "guide-restart"].includes(action))
      root.querySelector('[data-action="guide-next"], [data-action="guide-prev"]')?.focus();
  }
  return { view, planComparison, refresh, clear, click, change, copy, actionAvailable, authRequired, canAsk,
    select(id) { selected = id; } };
}
