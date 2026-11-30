import { createMeetingRecorder } from "./meeting-recorder.js";

export function createMeetingUI({ api, t, safe, button, title, user, active, render, show, onAuth }) {
  let data = null, projects = [], busy = false, audio = null, pipeline = null, review = null, validation = null, validating = false;
  let validationRequest = null;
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
      ${validating ? button("meeting-audio-cancel-validation", t("لغو اعتبارسنجی", "Cancel validation")) : ""}
      ${validation ? `<p role="status" data-audio-validation="${validation.status}">
        ${validation.status === "complete" ? t("صدا و کُدک تأیید شد.", "Audio and codec verified.") : t("بخش قابل‌بازیابی صدا تأیید شد.", "Recoverable audio prefix verified.")}
        ${Math.round(validation.durationMs / 1000)}s</p>` : ""}
      ${button("meeting-audio-refresh", t("به‌روزرسانی فهرست ضبط‌ها", "Refresh recordings"))}
      ${(audio?.recordings ?? []).filter((row) => !["recording", "paused"].includes(row.state))
        .map((row) => `<div class="work-row"><bdi>${row.state === "stopped" ? t("متوقف‌شده", "Stopped") : t("قطع‌شده", "Interrupted")}</bdi>
          ${row.bytes ? `<a class="outline" href="/api/meeting-audio?take=${encodeURIComponent(row.id)}">${t("دانلود صدا", "Download audio")}</a>` : ""}
          ${row.bytes && pipeline?.audioValidation ? button("meeting-audio-validate-" + row.id,
            t("اعتبارسنجی صدا", "Validate audio"), "outline", validating) : ""}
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
  function pipelineView(item) {
    const labels = {
      decisions: t("پیشنهاد مصوبه‌ها", "Decision suggestions"),
      transcription: t("تبدیل صدا به متن", "Transcription"),
      diarization: t("تفکیک گویندگان فارسی", "Persian speaker segmentation"),
      vision: t("بررسی تصویر", "Image understanding"),
      summary: t("خلاصه", "Summarization"), action_items: t("استخراج اقدام", "Action item extraction"),
      public_participation: t("مشارکت عمومی", "Public participation"),
      creator_advice: t("مشاورهٔ خصوصی سازنده", "Private Creator advice"),
      moderation: t("گردانندگی جلسه", "Moderation"),
    };
    const candidates = [
      ...(audio?.recordings ?? []).filter((row) => row.state === "stopped" && row.bytes)
        .map(({ id, elapsed }) => ({ id, title: t("صدا", "Audio") + " · " + Math.round(elapsed / 1000) + "s" })),
      ...pipeline.images.map(({ id, name }) => ({ id, title: name })),
      ...data.entries.filter(({ kind }) => kind === "transcript")
        .map(({ id, seq, text }) => ({ id, title: "#" + seq + " · " + text })),
    ];
    return `<section class="stack"><h3>${t("بازبینی پردازش جلسه", "Review meeting processing")}</h3>
      <p class="sub">${t("ارائه‌دهندهٔ مجاز فعال نیست. بازبینی هیچ پردازش خارجی را اجرا نمی‌کند.", "No approved provider is enabled. Review does not start external processing.")}</p>
      ${review ? `<div class="stack"><p>${t("منابع بازبینی‌شده", "Reviewed sources")} · <bdi>${review.selected.length}</bdi></p>
        ${review.selected.map((source) => `<p><bdi>${source.sequence ? "#" + source.sequence + " · " : ""}${safe(source.text ?? source.title ?? source.id)}</bdi></p>`).join("")}
        ${review.approvedContext.map(({ text }) => `<p><bdi>${safe(text)}</bdi></p>`).join("")}
        ${button("meeting-pipeline-request", t("بررسی امکان پردازش", "Check processing availability"))}
        ${button("meeting-pipeline-cancel", t("لغو بازبینی", "Cancel review"))}</div>`
        : !item.withdrawn && item.consent && candidates.length ? `<form id="meeting-pipeline-review" class="stack">
          <label>${t("مرحله", "Stage")} <select name="stage">${pipeline.stages.map(({ id }) =>
            `<option value="${id}">${labels[id]}</option>`).join("")}</select></label>
          <label>${t("منبع متناسب با مرحله", "Source matching the stage")} <select name="sources" multiple required>${candidates.map(({ id, title }) =>
            `<option value="${safe(id)}">${safe(title)}</option>`).join("")}</select></label>
          ${user()?.bootstrap ? `<label>${t("درخواست زمینهٔ سازمانی اختیاری", "Optional organizational context query")} <input name="contextQuery" maxlength="200"></label>` : ""}
          <button type="submit" class="primary">${t("بازبینی منابع", "Review sources")}</button></form>` : ""}
    </section>`;
  }
  function leave() {
    validationRequest?.abort();
    recorder.leave();
  }
  async function process(body) {
    const requester = user(), meeting = data?.meeting?.id;
    const controller = body.operation === "request" ? new AbortController() : null;
    if (controller) {
      if (validating) return;
      validationRequest = controller;
      validating = true;
      render();
    }
    try {
      const result = await api("meeting-pipeline", body, controller?.signal);
      if (requester === user() && active() && data?.meeting?.id === meeting)
        review = result.state === "review" ? result : null;
    } catch (error) {
      if (requester !== user() || !active() || data?.meeting?.id !== meeting) return;
      review = null;
      if (error.name === "AbortError" || error.message === "meeting_validation_canceled") return;
      if (error.message === "meeting_validator_unavailable" || error.message === "meeting_audio_invalid")
        show(t("اعتبارسنجی صوت انجام نشد.", "Audio validation did not pass."));
      else show(error.message === "meeting_provider_unavailable"
        ? t("ارائه‌دهندهٔ مجاز فعال نیست.", "No approved provider is enabled.")
        : t("منابع یا مجوز پردازش معتبر نیستند.", "Sources or processing permissions are invalid."));
    } finally {
      if (controller && validationRequest === controller) {
        validationRequest = null;
        validating = false;
      }
      if (requester === user() && active()) render();
    }
  }
  function view() {
    const item = data?.meeting;
    const allowed = user()?.role === "creator" || (user()?.entitlement ?? user()?.membership)?.limits.meetings;
    if (!allowed) return title("meetings") + `<p class="sub">${t("جلسات در طرح فعلی در دسترس نیست.", "Meetings are unavailable on the current plan.")}</p>`;
    const kindLabels = kinds(), modeLabels = modes();
    return title("meetings") + `<section class="surface stack" aria-busy="${busy}">
      <p class="sub">${t("ثبت دستی و ضبط صوتی خصوصی. دوربین و مشارکت زنده غیرفعال‌اند.", "Private manual notes and optional audio. Camera and live participation are unavailable.")}</p>
      ${button("meeting-list", t("فهرست جلسات", "Meeting list"))}
      ${!data ? "" : !item ? `
      <form id="meeting-search" class="controls"><label>${t("جست‌وجوی جلسه", "Search meetings")} <input name="query" maxlength="120"></label><button type="submit" class="outline">${t("جست‌وجو", "Search")}</button></form>
      ${data.meetings.map((row) => `<div class="work-row"><bdi>${safe(row.title)}</bdi>
        ${button("meeting-open-" + row.id, t("باز کردن", "Open"))}</div>`).join("")}
      ${projects.length ? `<form id="meeting-create" class="stack">
        <label>${t("عنوان جلسه", "Meeting title")} <input name="title" required maxlength="120"></label>
        <label>${t("پروژه", "Project")} <select name="project">${projects.map((p) => `<option value="${safe(p.id)}">${safe(p.name)}</option>`).join("")}</select></label>
        <label>${t("حالت جلسه", "Meeting mode")} <select name="mode">${options(modeLabels)}</select></label>
        <label>${t("تعداد شرکت‌کنندگان", "Participants")} <input type="number" name="participants" min="1" max="30" value="1" required></label>
        <label>${t("روز نگهداری", "Retention days")} <select name="retention"><option>7</option><option selected>30</option><option>90</option></select></label>
        <button type="submit" class="primary">${t("ساخت جلسه", "Create meeting")}</button></form>` :
        `<div class="stack"><p class="sub">${t("برای ثبت جلسه، یک پروژه بسازید.", "Create a project to organize this meeting.")}</p>
        ${button("tab-projects",t("ساخت پروژه","Create a project"),"primary")}</div>`}` : `
      <h2><bdi>${safe(item.title)}</bdi></h2><p>${modeLabels[item.mode]}</p>
      ${item.withdrawn ? `<p>${t("رضایت پس گرفته شد.", "Consent was withdrawn.")}</p>` : ""}
      <p>${{ ready: t("در انتظار رضایت", "Consent pending"), open: t("ثبت دستی فعال", "Manual entry active"),
        paused: t("مکث", "Paused"), closed: t("پایان‌یافته", "Closed") }[item.state]}</p>
      ${audioView(item)}
      ${pipeline ? pipelineView(item) : ""}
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
        ${data.entries.some(({ kind }) => kind === "transcript") ? `<label>${t("منابع برای خلاصه، مصوبه یا اقدام", "Transcript sources for summaries, decisions or actions")}
          <select name="sources" multiple>${data.entries.filter(({ kind }) => kind === "transcript").map(({ id, seq, text }) =>
            `<option value="${safe(id)}">#${seq} · ${safe(text)}</option>`).join("")}</select></label>` : ""}
        <button type="submit" class="primary">${t("افزودن یادداشت", "Add entry")}</button></form>` : ""}
      ${data.entries.map((entry) => `<div class="work-row"><bdi>${kindLabels[entry.kind]} · ${safe(entry.text)}
        ${entry.kind === "transcript" ? ` · ${entry.elapsed / 1000}s · ${entry.speaker}${entry.uncertain ? "?" : ""}` : ""}
        ${entry.assigned ? " · " + safe(entry.assigned) : ""}${entry.due ? " · " + safe(entry.due) : ""}
        ${entry.sources.map((id) => " · #" + data.entries.find((row) => row.id === id)?.seq).join("")}</bdi>
        ${item.consent && !item.withdrawn && entry.kind === "transcript" ? `<details><summary>${t("اصلاح رونوشت", "Correct transcript")}</summary>
          <form id="meeting-correct-${entry.id}" class="stack">
            <input type="hidden" name="revision" value="${entry.revision}">
            <label>${t("متن", "Text")} <input name="text" dir="auto" maxlength="1000" required value="${safe(entry.text)}"></label>
            <label>${t("گوینده", "Speaker")} <input type="number" name="speaker" min="1" max="${item.participants}" value="${entry.speaker}" required></label>
            <label><input type="checkbox" name="uncertain" ${entry.uncertain ? "checked" : ""}> ${t("گوینده نامطمئن", "Speaker uncertain")}</label>
            <button type="submit" class="outline">${t("ذخیرهٔ اصلاح", "Save correction")}</button>
          </form></details>` : ""}
        ${entry.stale ? `<p>${t("منبع اصلاح شده است. رونوشت و متن این مورد را دوباره بررسی کنید.", "A source changed. Review the transcript and this entry again.")}</p>
          ${item.withdrawn ? "" : `<form id="meeting-source-review-${entry.id}"><input type="hidden" name="revision" value="${entry.revision}">
            <button type="submit" class="outline">${t("تأیید بازبینی منبع", "Confirm source review")}</button></form>`}` : ""}
        ${item.state === "closed" && !item.withdrawn && !entry.stale && ["summary", "decision"].includes(entry.kind)
          ? button("meeting-knowledge-" + (entry.linked ? "unlink-" : "link-") + entry.id, entry.linked
            ? t("حذف پیوند دانش پروژه", "Unlink project knowledge") : t("پیوند به دانش پروژه", "Link as project knowledge")) : ""}
        ${item.state === "closed" && !item.withdrawn && !entry.stale && entry.task ? `<form id="meeting-reminder-${entry.id}"><label>${t("زمان یادآوری وظیفه", "Task reminder time")}
          <input type="datetime-local" name="due" required></label><button type="submit" class="outline">${t("تأیید یادآوری", "Approve reminder")}</button></form>` : ""}
        ${item.state === "closed" && !item.withdrawn && !entry.stale && entry.kind === "action" && !entry.promoted ? button("meeting-task-" + entry.id, t("تأیید ساخت وظیفه", "Approve task creation")) : ""}</div>`).join("")}
      ${item.state === "closed" ? ["json", ...data.formats].map((format) =>
        `<a class="outline" href="/api/meetings?id=${encodeURIComponent(item.id)}&export=${format}&lang=${document.documentElement.lang}">${t("دریافت", "Download")} ${format.toUpperCase()}</a>`).join("") : ""}
      ${button("meeting-delete", t("حذف جلسه", "Delete meeting"))}`}
    </section>`;
  }
  async function load({ id, body, query } = {}) {
    if (busy) return;
    const requester = user();
    busy = true;
    try {
      const result = await api("meetings" + (id ? "?id=" + encodeURIComponent(id) : query ? "?q=" + encodeURIComponent(query) : ""), body);
      if (!result.meeting) {
        const workspace = await api("actions");
        if (user() !== requester || !active()) return;
        projects = workspace.projects;
      }
      if (user() === requester && active()) {
        if (data?.meeting?.id !== result.meeting?.id) audio = pipeline = review = validation = null;
        data = result;
        if (result.meeting) {
          const target = result.meeting.id;
          const [catalog] = await Promise.all([
            api("meeting-pipeline?meeting=" + encodeURIComponent(target)),
            recordings(target, requester),
          ]);
          if (user() === requester && active() && data?.meeting?.id === target) pipeline = catalog;
        }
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
    const submitted = new FormData(form);
    const fields = Object.fromEntries(submitted);
    form.querySelector("[type=submit]").disabled = true;
    if (form.id === "meeting-search") return load({ query: fields.query });
    if (form.id === "meeting-create") {
      const { participants, retention, ...values } = fields;
      return load({ body: { operation: "create", ...values, participants: Number(participants), retention: Number(retention) } });
    }
    const id = data.meeting.id;
    if (form.id === "meeting-pipeline-review") return process({
      operation: "review", id, stage: fields.stage, sources: submitted.getAll("sources"),
      ...(fields.contextQuery?.trim() ? { contextQuery: fields.contextQuery.trim() } : {}),
    });
    if (form.id.startsWith("meeting-correct-")) return load({ body: {
      operation: "correct_transcript", id, entry: form.id.slice("meeting-correct-".length),
      revision: Number(fields.revision), text: fields.text, speaker: Number(fields.speaker), uncertain: fields.uncertain === "on",
    } });
    if (form.id.startsWith("meeting-source-review-")) return load({ body: {
      operation: "review_sources", id, entry: form.id.slice("meeting-source-review-".length), revision: Number(fields.revision),
    } });
    if (form.id.startsWith("meeting-reminder-")) return load({ body: {
      operation: "approve_reminder", id, entry: form.id.slice("meeting-reminder-".length),
      due: new Date(fields.due).valueOf(),
    } });
    if (form.id === "meeting-audio-start") return recorder.start(id, fields.audioConsent === "on");
    if (form.id === "meeting-start") return load({ body: { operation: "start", id, consent: fields.consent === "on" } });
    const { kind, text } = fields;
    return load({ body: {
      operation: "append", id, kind, text,
      ...(kind === "transcript" ? { elapsed: Number(fields.elapsed) * 1000, speaker: Number(fields.speaker), uncertain: fields.uncertain === "on" } :
        {
          ...(kind === "action" ? { assigned: fields.assigned, due: fields.due } : {}),
          sources: submitted.getAll("sources"),
        }),
    } });
  }
  async function click(action) {
    if (action === "meeting-list" || action.startsWith("meeting-open-")) {
      leave();
      return action === "meeting-list" ? load() : load({ id: action.slice("meeting-open-".length) });
    }
    const id = data?.meeting?.id;
    if (!id) return;
    if (action.startsWith("meeting-audio-")) {
      const operation = action.slice("meeting-audio-".length);
      const requester = user();
      if (operation === "cancel-validation") {
        validationRequest?.abort();
        await api("meeting-pipeline", { operation: "cancel_validation" }).catch(() => {});
        return;
      }
      if (operation.startsWith("validate-") && !validating) {
        validating = true;
        const controller = new AbortController();
        validationRequest = controller;
        validation = null;
        render();
        try {
          const result = await api("meeting-pipeline", { operation: "validate_audio", id, take: operation.slice(9) }, controller.signal);
          if (requester === user() && active() && data?.meeting?.id === id) validation = result.validation;
        } catch (error) {
          if (requester === user() && active() && data?.meeting?.id === id && error.message !== "meeting_validation_canceled" && error.name !== "AbortError")
            show(t("صدا تأیید نشد یا اعتبارسنج در دسترس نیست.", "Audio was rejected or the validator is unavailable."));
        } finally {
          if (validationRequest === controller) {
            validationRequest = null;
            validating = false;
          }
          if (requester === user() && active()) render();
        }
        return;
      }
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
    if (action.startsWith("meeting-pipeline-") && review)
      return process({ operation: action.slice("meeting-pipeline-".length), approval: review.approval });
    const knowledge = /^meeting-knowledge-(link|unlink)-([a-z0-9-]+)$/u.exec(action);
    if (knowledge) return load({ body: { operation: "knowledge_link", id, entry: knowledge[2], linked: knowledge[1] === "link" } });
    if (action.startsWith("meeting-task-"))
      return load({ body: { operation: "approve_task", id, entry: action.slice("meeting-task-".length) } });
    const operation = action.slice("meeting-".length);
    if (operation === "delete" && !confirm(t("این جلسه و متن آن حذف شود؟", "Delete this meeting and its transcript?"))) return;
    if (["pause", "resume", "stop", "delete", "withdraw"].includes(operation)) {
      if (operation !== "resume") leave();
      return load({ body: { operation, id } });
    }
  }
  return { view, load, submit, click, leave, clear() { leave(); data = audio = pipeline = review = validation = null; projects = []; busy = false; } };
}
