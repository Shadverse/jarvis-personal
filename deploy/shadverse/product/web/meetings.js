import { createMeetingRecorder } from "./meeting-recorder.js";

export function createMeetingUI({ api, t, safe, button, title, user, active, render, show, onAuth }) {
  let data = null, projects = [], busy = false, audio = null;
  const recorder = createMeetingRecorder({
    api,
    visible: () => active() && !document.hidden && Boolean(user()),
    render: () => { if (active()) render(); },
  });
  async function recordings(id, requester = user()) {
    try {
      const result = await api("meeting-audio?meeting=" + encodeURIComponent(id));
      if (user() === requester && active() && data?.meeting?.id === id) audio = result;
    } catch { /* A previous meeting or session may have just closed. */ }
  }
  function audioView(item) {
    const state = recorder.state();
    const labels = {
      stopped: t("ضبط متوقف است.", "Recording stopped."), requesting: t("در انتظار مجوز میکروفون", "Waiting for microphone permission"),
      recording: t("در حال ضبط صدا", "Recording audio"), paused: t("ضبط در مکث است", "Recording paused"),
      denied: t("مجوز میکروفون رد شد.", "Microphone permission denied."), failed: t("ضبط انجام نشد یا قطع شد.", "Recording failed or was interrupted."),
    };
    const live = recorder.active();
    return `<section class="stack">
      <h3>${t("ضبط خصوصی جلسه", "Private meeting recording")}</h3>
      <p data-meeting-audio-state="${state}" role="status">${labels[state]}</p>
      <p class="sub">${t("ضبط فقط در تب فعال و مرورگر سازگار انجام می‌شود. صدا به متن تبدیل نشده است.", "Recording requires a foreground tab and a compatible browser. Audio has not been transcribed.")}</p>
      ${!live && item.state === "open" ? `<form id="meeting-audio-start" class="stack">
        <label><input name="audioConsent" type="checkbox" required> ${t("همهٔ شرکت‌کنندگان با ضبط و نگهداری صدا موافقت کرده‌اند.", "All participants consented to recording and retaining audio.")}</label>
        <button type="submit" class="primary">${t("شروع ضبط صدا", "Start audio recording")}</button></form>` : ""}
      ${live ? `<div class="controls">${state === "recording" ? button("meeting-audio-pause", t("مکث ضبط", "Pause recording")) : ""}
        ${state === "paused" ? button("meeting-audio-resume", t("ادامهٔ ضبط", "Resume recording")) : ""}
        ${state !== "requesting" ? button("meeting-audio-stop", t("توقف ضبط", "Stop recording")) : ""}
        ${button("meeting-audio-cancel", t("لغو و پاک کردن این ضبط", "Cancel and discard recording"))}</div>` : ""}
      ${button("meeting-audio-refresh", t("به‌روزرسانی فهرست ضبط‌ها", "Refresh recordings"))}
      ${(audio?.recordings ?? []).filter((row) => !["recording", "paused"].includes(row.state))
        .map((row) => `<div class="work-row"><bdi>${row.state === "stopped" ? t("متوقف‌شده", "Stopped") : t("قطع‌شده", "Interrupted")}</bdi>
          ${row.bytes ? `<a class="outline" href="/api/meeting-audio?take=${encodeURIComponent(row.id)}">${t("دانلود صدا", "Download audio")}</a>` : ""}
          ${button("meeting-audio-delete-" + row.id, t("حذف صدا", "Delete audio"))}</div>`).join("")}
    </section>`;
  }
  const modes = () => ({
    observer: t("ناظر خاموش", "Silent Observer"),
    participant: t("شرکت‌کنندهٔ فعال", "Active Participant"),
    advisor: t("مشاور خصوصی", "Private Advisor"),
    moderator: t("گردانندهٔ جلسه", "Meeting Moderator"),
  });
  const kinds = () => ({
    transcript: t("متن دستی", "Manual transcript"), summary: t("خلاصه", "Summary"),
    decision: t("مصوبه", "Decision"), action: t("اقدام", "Action item"),
  });
  function options(labels) {
    return Object.entries(labels).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
  }
  function view() {
    const item = data?.meeting;
    const allowed = user()?.role === "creator" || user()?.entitlement?.limits.meetings;
    if (!allowed) return title("meetings") + `<p class="sub">${t("جلسات در طرح فعلی در دسترس نیست.", "Meetings are unavailable on the current plan.")}</p>`;
    const kindLabels = kinds(), modeLabels = modes();
    return title("meetings") + `<section class="surface stack" aria-busy="${busy}">
      <p class="sub">${t("ثبت دستی و ضبط صوتی خصوصی. دوربین و مشارکت زنده غیرفعال‌اند.", "Private manual notes and optional audio. Camera and live participation are unavailable.")}</p>
      ${button("meeting-list", t("فهرست جلسات", "Meeting list"))}
      ${!data ? "" : !item ? `
      ${data.meetings.map((row) => `<div class="work-row"><bdi>${safe(row.title)}</bdi>
        ${button("meeting-open-" + row.id, t("باز کردن", "Open"))}</div>`).join("")}
      ${projects.length ? `<form id="meeting-create" class="stack">
        <label>${t("عنوان جلسه", "Meeting title")} <input name="title" required maxlength="120"></label>
        <label>${t("پروژه", "Project")} <select name="project">${projects.map((p) => `<option value="${safe(p.id)}">${safe(p.name)}</option>`).join("")}</select></label>
        <label>${t("حالت جلسه", "Meeting mode")} <select name="mode">${options(modeLabels)}</select></label>
        <label>${t("تعداد شرکت‌کنندگان", "Participants")} <input type="number" name="participants" min="1" max="30" value="1" required></label>
        <label>${t("روز نگهداری", "Retention days")} <select name="retention"><option>7</option><option selected>30</option><option>90</option></select></label>
        <button type="submit" class="primary">${t("ساخت جلسه", "Create meeting")}</button></form>` :
        `<p class="sub">${t("ابتدا پروژه‌ای در فضای کار بسازید.", "Create a workspace project first.")}</p>`}` : `
      <h2><bdi>${safe(item.title)}</bdi></h2><p>${modeLabels[item.mode]}</p>
      ${item.withdrawn ? `<p>${t("رضایت پس گرفته شد.", "Consent was withdrawn.")}</p>` : ""}
      <p>${{ ready: t("در انتظار رضایت", "Consent pending"), open: t("ثبت دستی فعال", "Manual entry active"),
        paused: t("مکث", "Paused"), closed: t("پایان‌یافته", "Closed") }[item.state]}</p>
      ${audioView(item)}
      ${item.state === "ready" ? `<form id="meeting-start" class="stack">
        <label><input type="checkbox" name="consent" required> ${t("همهٔ شرکت‌کنندگان با ثبت و نگهداری متن دستی موافقت کرده‌اند.", "All participants agreed to manual notes and retention.")}</label>
        <button type="submit" class="primary">${t("شروع ثبت دستی", "Start manual notes")}</button></form>` : ""}
      ${["open", "paused"].includes(item.state) ? `<div class="controls">
        ${item.state === "open" ? button("meeting-pause", t("مکث", "Pause")) : button("meeting-resume", t("ادامه", "Resume"))}
        ${button("meeting-stop", t("پایان جلسه", "Close meeting"))}
        ${button("meeting-withdraw", t("پس گرفتن رضایت", "Withdraw consent"))}</div>` : ""}
      ${item.state === "open" ? `<form id="meeting-entry" class="stack">
        <label>${t("نوع یادداشت", "Entry type")} <select name="kind">${options(kindLabels)}</select></label>
        <label>${t("متن", "Text")} <input name="text" maxlength="1000" required></label>
        <fieldset><legend>${t("برای متن گفت‌وگو", "For transcript entries")}</legend>
        <label>${t("ثانیه از آغاز", "Seconds from start")} <input name="elapsed" type="number" min="0" max="28800" value="0"></label>
        <label>${t("شماره گوینده", "Speaker number")} <input name="speaker" type="number" min="1" value="1" max="${item.participants}"></label>
        <label><input name="uncertain" type="checkbox" checked> ${t("گوینده نامطمئن", "Speaker uncertain")}</label></fieldset>
        <fieldset><legend>${t("برای اقدام", "For action items")}</legend>
        <label>${t("مسئول", "Assignee")} <input name="assigned" maxlength="80"></label>
        <label>${t("مهلت", "Due date")} <input type="date" name="due"></label></fieldset>
        <button type="submit" class="primary">${t("افزودن یادداشت", "Add entry")}</button></form>` : ""}
      ${data.entries.map((entry) => `<div class="work-row"><bdi>${kindLabels[entry.kind]} · ${safe(entry.text)}
        ${entry.kind === "transcript" ? ` · ${entry.elapsed / 1000}s · ${entry.speaker}${entry.uncertain ? "?" : ""}` : ""}
        ${entry.assigned ? " · " + safe(entry.assigned) : ""}${entry.due ? " · " + safe(entry.due) : ""}</bdi>
        ${item.state === "closed" && entry.kind === "action" && !entry.promoted ? button("meeting-task-" + entry.id, t("تأیید ساخت وظیفه", "Approve task creation")) : ""}</div>`).join("")}
      ${item.state === "closed" ? ["json", ...data.formats].map((format) =>
        `<a class="outline" href="/api/meetings?id=${encodeURIComponent(item.id)}&export=${format}&lang=${document.documentElement.lang}">${t("دریافت", "Download")} ${format.toUpperCase()}</a>`).join("") : ""}
      ${button("meeting-delete", t("حذف جلسه", "Delete meeting"))}`}
    </section>`;
  }
  async function load({ id, body } = {}) {
    if (busy) return;
    const requester = user();
    busy = true;
    try {
      const result = await api("meetings" + (id ? "?id=" + encodeURIComponent(id) : ""), body);
      if (!result.meeting) {
        const workspace = await api("actions");
        if (user() !== requester || !active()) return;
        projects = workspace.projects;
      }
      if (user() === requester && active()) {
        if (data?.meeting?.id !== result.meeting?.id) audio = null;
        data = result;
        if (result.meeting) await recordings(result.meeting.id, requester);
      }
    } catch (error) {
      if (user() !== requester || !active()) return;
      if (error.message === "auth") return onAuth();
      show(error.message === "plan_required"
        ? t("جلسات در طرح فعلی در دسترس نیست.", "Meetings are unavailable on the current plan.")
        : t("درخواست جلسه انجام نشد. وضعیت جلسه و مقادیر را بررسی کنید.", "Meeting request failed. Check the meeting state and values."));
    } finally {
      if (user() === requester) {
        busy = false;
        if (active()) render();
      }
    }
  }
  function submit(form) {
    const fields = Object.fromEntries(new FormData(form));
    form.querySelector("[type=submit]").disabled = true;
    if (form.id === "meeting-create") {
      const { participants, retention, ...values } = fields;
      return load({ body: { operation: "create", ...values, participants: Number(participants), retention: Number(retention) } });
    }
    const id = data.meeting.id;
    if (form.id === "meeting-audio-start") return recorder.start(id, fields.audioConsent === "on");
    if (form.id === "meeting-start") return load({ body: { operation: "start", id, consent: fields.consent === "on" } });
    const { kind, text } = fields;
    return load({ body: {
      operation: "append", id, kind, text,
      ...(kind === "transcript" ? { elapsed: Number(fields.elapsed) * 1000, speaker: Number(fields.speaker), uncertain: fields.uncertain === "on" } :
        kind === "action" ? { assigned: fields.assigned, due: fields.due } : {}),
    } });
  }
  async function click(action) {
    if (action === "meeting-list" || action.startsWith("meeting-open-")) {
      recorder.leave();
      return action === "meeting-list" ? load() : load({ id: action.slice("meeting-open-".length) });
    }
    const id = data?.meeting?.id;
    if (!id) return;
    if (action.startsWith("meeting-audio-")) {
      const operation = action.slice("meeting-audio-".length);
      const requester = user();
      if (operation.startsWith("delete-")) {
        if (!confirm(t("این ضبط حذف شود؟", "Delete this recording?"))) return;
        try {
          const result = await api("meeting-audio", { operation: "delete", id: operation.slice(7) });
          if (requester === user() && active() && data?.meeting?.id === id) audio = result;
        } catch { show(t("حذف ضبط انجام نشد.", "Recording deletion failed.")); }
      } else if (operation === "refresh") {
        await recordings(id, requester);
      } else if (["pause", "resume", "stop", "cancel"].includes(operation)) {
        await recorder.change(operation);
        await recordings(id, requester);
      }
      if (requester === user() && active()) render();
      return;
    }
    if (action.startsWith("meeting-task-"))
      return load({ body: { operation: "approve_task", id, entry: action.slice("meeting-task-".length) } });
    const operation = action.slice("meeting-".length);
    if (operation === "delete" && !confirm(t("این جلسه و متن آن حذف شود؟", "Delete this meeting and its transcript?"))) return;
    if (["pause", "resume", "stop", "delete", "withdraw"].includes(operation)) {
      if (operation !== "resume") recorder.leave();
      return load({ body: { operation, id } });
    }
  }
  return { view, load, submit, click, leave: recorder.leave, clear() { recorder.leave(); data = audio = null; projects = []; busy = false; } };
}
