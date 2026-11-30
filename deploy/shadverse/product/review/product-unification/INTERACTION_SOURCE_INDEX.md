# Product interaction source index

Generated from product-owned templates and server route conditionals. Conditional controls have separate occurrences. Template expressions denote dynamic families. This is a source index; browser coverage is documented separately.

## web/adaptive-intelligence.js

| Line | Declaration |
| ---: | --- |
| 37 | ${inferenceId ? button("personal-adaptive-revoke-" + inferenceId + "/" + index, |
| 59 | &lt;form id="adaptive-request" class="stack"&gt; |
| 60 | &lt;label&gt;${t("محدوده", "Scope")} &lt;select name="scope"&gt;${scopes}&lt;/select&gt;&lt;/label&gt; |
| 62 | &lt;input name="request" maxlength="500" dir="auto" value="${safe(request)}"&gt;&lt;/label&gt; |
| 64 | ${Object.entries(sources).map(([id, label]) =&gt; `&lt;label&gt;&lt;input type="checkbox" name="source" |
| 75 | &lt;details&gt;&lt;summary&gt;${t("دلیل و شواهد پیشنهاد", "Why this was suggested")}&lt;/summary&gt; |
| 84 | ${button("personal-open-" + row.related.id, t("بازکردن مهارت برای اصلاح", "Open skill to revise"))}` : ""} |
| 85 | &lt;div class="controls"&gt;${button("personal-adaptive-propose-" + row.id, t("ساخت پیش‌نویس", "Create draft"), "outline", row.duplicate)} |
| 86 | ${button("personal-adaptive-infer-" + row.id, t("ذخیره به‌عنوان استنباط", "Save as inference"))}&lt;/div&gt; |
| 89 | ${recommendations.length ? recommendations.map((row) =&gt; button("personal-open-" + row.id, |
| 99 | ${row.origin === "inferred" ? button("personal-adaptive-evidence-" + row.id, t("بازبینی شواهد", "Review evidence")) : ""} |
| 100 | ${button("personal-adaptive-edit-" + row.id, t("اصلاح یا تأیید", "Correct or confirm"))} |
| 101 | ${button("personal-adaptive-toggle-" + row.id, row.enabled ? t("غیرفعال‌کردن", "Disable") : t("فعال‌کردن", "Enable"))} |
| 102 | ${button("personal-adaptive-remove-" + row.id, t("حذف", "Remove"))}&lt;/div&gt;&lt;/section&gt;`).join("")} |
| 103 | &lt;form id="adaptive-profile" class="stack"&gt; |
| 104 | &lt;label&gt;${t("نوع اطلاعات", "Category")} &lt;select name="category"&gt;${profile.categories.map((id) =&gt; |
| 106 | &lt;label&gt;${t("اطلاعات تأییدشده", "Confirmed information")} &lt;input name="value" required maxlength="500" dir="auto" value="${safe(target?.value ?? "")}"&gt;&lt;/label&gt; |

## web/app.js

| Line | Declaration |
| ---: | --- |
| 289 | `&lt;button class="outline lang" data-action="lang"&gt;${icon("globe")}${t("EN", "فارسی")}&lt;/button&gt;`; |
| 291 | `&lt;button type="button" class="${cls}" data-action="${action}"${disabled ? " disabled" : ""}&gt;${body}&lt;/button&gt;`; |
| 347 | `&lt;label&gt;${text}&lt;span class="field"&gt;${icon(ico)}&lt;input name="${id}" type="${type}" autocomplete="${ac}" required dir="${id === "code" ? "ltr" : id === "name" ? "auto" : lang === "fa" ? "rtl" : "ltr"}" placeholder="${placeholder}" ${id === "name" ? 'minlength="3" maxlength="48" pattern="[A-Za-z0-9_.\\-]+" autocapitalize="none" spellcheck="false"' : id === "code" ? 'minlength="43" maxlength="43" autocapitalize="none" spellcheck="false"' : 'minlength="12" maxlength="256"'}&gt;${id === "password" ? button("reveal", icon("eye"), "eye") : ""}&lt;/span&gt;&lt;/label&gt;`; |
| 353 | &lt;form id="auth" method="post" action="/api/${recovery ? "recover" : activation ? "activate" : "login"}"&gt; |
| 354 | &lt;input type="hidden" name="entry" value="${entryPage}"&gt; |
| 355 | &lt;input type="hidden" name="destination" value="${authCapability ? "guide" : guestModules()[authIntent]?.destination ?? resumeDestination() ?? (guideEntry ? "guide" : "main")}"&gt; |
| 356 | &lt;input type="hidden" name="capability" value="${safe(authCapability ?? resumeCapability ?? "")}"&gt; |
| 357 | &lt;input type="hidden" name="language" value="${lang}"&gt; |
| 361 | : `&lt;label class="remember-device"&gt;&lt;input type="checkbox" name="remember"&gt; ${t("من را در این دستگاه خصوصی به خاطر بسپار (۷ روز)", "Remember me on this private device (7 days)")}&lt;/label&gt;`} |
| 363 | &lt;div class="gateactions"&gt;${activation &#124;&#124; recovery ? button("auth-back", t("بازگشت به ورود", "Back to sign in"), "textbtn") |
| 364 | : button("activation", t("فعال‌سازی با کد ثبت‌نام", "Activate with a registration code"), "textbtn") + |
| 365 | button("recovery", t("بازیابی رمز عبور", "Recover password"), "textbtn")}&lt;/div&gt; |
| 366 | ${canPreview &amp;&amp; !contextual ? button("review", t("مشاهدهٔ پیش‌نمایش", "Explore visual preview"), "reviewbtn") : ""} |
| 367 | ${contextual ? button("guest-dismiss", t("بستن", "Close"), "textbtn") : ""}&lt;/${section}&gt;`; |
| 391 | return `&lt;div class="shell orbit-shell guest-shell dna-shell" data-page="guest"&gt;${room()}&lt;aside id="product-navigation" class="rail glass ${drawer ? "open" : ""}"&gt;${button("menu", icon("close"), "iconbtn drawerclose")}${brand()} |
| 393 | `&lt;button type="button" class="navbtn${key === guestModule ? " selected" : ""}" data-action="guest-view-${key}"${key === guestModule ? ' aria-current="page"' : ""} aria-label="${safe(module.name)}"&gt;${crystalIcon(guestIcons[key])}&lt;span class="orbit-label"&gt;${safe(module.name)}&lt;/span&gt;&lt;/button&gt;` |
| 395 | &lt;/aside&gt;&lt;button class="scrim ${drawer ? "open" : ""}" aria-label="${t("بستن منو", "Close menu")}" data-action="menu"&gt;&lt;/button&gt; |
| 396 | &lt;main class="main"${drawerInert(800)}&gt;&lt;header class="top dna-topline"&gt;&lt;div class="topstart"&gt;${button("menu", icon("menu"), "iconbtn mobilemenu")}&lt;/div&gt; |
| 397 | &lt;div class="topname"&gt;${dnaWordmark()}&lt;span class="dna-product-page"&gt;${page === "guest" ? "" : label(page)}&lt;/span&gt;&lt;/div&gt;&lt;div class="topactions"&gt;${language()}${button("guest-signin", label("login"))}&lt;/div&gt;&lt;/header&gt; |
| 402 | ${current.destination ? button("guest-continue", t("ورود برای ادامه", "Sign in to continue") + icon("arrow"), "primary") : ""} |
| 406 | button("guest-tile-" + id, crystalIcon(guestIcons[id]) + "&lt;span&gt;&lt;strong&gt;" + safe(modules[id].name) + |
| 420 | app.querySelector(`[data-action="${trigger}"]`)?.focus(); |
| 449 | ${button("memory-rank", t("یافتن حافظهٔ مرتبط", "Find relevant memory"), "outline", sending)} |
| 453 | &lt;label&gt;&lt;input id="memory-earlier" type="checkbox" ${includeEarlierQuestions ? "checked" : ""}&gt; |
| 455 | ${session?.bootstrap ? `&lt;label&gt;&lt;input id="memory-bootstrap" type="checkbox" ${includeBootstrap ? "checked" : ""}&gt; |
| 458 | &lt;ul&gt;${reviewed.recommendations.map(({ id, title, version }) =&gt; `&lt;li&gt;${button("context-skill-" + id, |
| 461 | ${preview?.length ? `&lt;div id="ranked-context"&gt;${button("memory-unrank", t("برداشتن زمینه", "Remove context"))} |
| 468 | return `&lt;div class="controls"&gt;${button("intent-preview", t("بازبینی اقدام", "Review action"))} |
| 472 | new Date(plan.due).toLocaleString(lang === "fa" ? "fa-IR" : "en")) : ""}&lt;/bdi&gt;${button("intent-confirm", t("تأیید و اجرا", "Confirm and run"))}`} |
| 473 | ${button("intent-cancel", t("لغو اقدام", "Cancel action"))}&lt;/div&gt;` : ""}&lt;/div&gt;`; |
| 477 | return button("routing-load", t("انتخاب مسیر مدل", "Choose model routing")); |
| 486 | &lt;label&gt;${t("مسیر مدل", "Model routing")} &lt;select id="routing-mode"&gt; |
| 489 | ${routingChoice?.strategy === "manual" ? `&lt;label&gt;${t("مدل", "Model")} &lt;select id="routing-route"&gt; |
| 502 | ${!list ? button("thread-load", t("نمایش گفت‌وگوها", "Show conversations"), "outline", catalogBusy) : ` |
| 503 | &lt;form id="thread-search" class="controls"&gt; |
| 504 | &lt;label&gt;${t("جست‌وجوی گفت‌وگو", "Search conversations")} &lt;input name="query" type="search" dir="auto" maxlength="120" value="${safe(conversationQuery)}"&gt;&lt;/label&gt; |
| 507 | &lt;form id="thread-create" class="controls"&gt; |
| 508 | &lt;label&gt;${t("عنوان گفت‌وگوی تازه", "New conversation name")} &lt;input name="title" dir="auto" maxlength="120" required&gt;&lt;/label&gt; |
| 509 | &lt;label&gt;${t("پروژه", "Project")} &lt;select name="project"&gt; |
| 515 | ${button("thread-previous", t("تاریخچهٔ پیشین", "Previous history"), "outline", !selected &#124;&#124; sending &#124;&#124; catalogBusy)} |
| 516 | ${list.length ? `&lt;ul&gt;${list.map((thread) =&gt; `&lt;li&gt;${button("thread-open-" + thread.id, |
| 520 | ${selected ? `&lt;form id="thread-rename" class="controls"&gt; |
| 521 | &lt;label&gt;${t("عنوان گفت‌وگو", "Conversation title")} &lt;input name="title" dir="auto" maxlength="120" required value="${safe(selected.title)}"&gt;&lt;/label&gt; |
| 523 | ${button("thread-delete", t("حذف تاریخچهٔ محلی", "Delete local history"), "outline", sending &#124;&#124; catalogBusy)}&lt;/form&gt;` : ""} |
| 541 | .map(([key, [caption]]) =&gt; button("prompt-" + key, caption, "starter")).join("")}&lt;/div&gt;&lt;/div&gt;&lt;/section&gt;`} |
| 543 | ${historyBefore !== null &#124;&#124; historyError ? button("conversation-history", t("بارگیری پیام‌های پیشین", "Load earlier messages")) : ""} |
| 548 | .map(([key, [caption]]) =&gt; button("prompt-" + key, caption, "starter")).join("")}&lt;/div&gt;` : ""} |
| 549 | &lt;form id="conversation" class="composer glass"&gt;&lt;textarea id="draft" dir="auto" maxlength="4000" aria-label="${t("پیام", "Message")}" placeholder="${t("برای جارویس شادوِرس بنویسید…", "Write your message…")}"&gt;${safe(draft)}&lt;/textarea&gt; |
| 551 | ${button("guide-use-draft", t("جایگزینی پیش‌نویس با این پرسش", "Replace draft with this question"))}&lt;/div&gt;` : ""} |
| 552 | ${connected &amp;&amp; selectedMemory ? `&lt;div class="controls selected-memory"&gt;&lt;bdi&gt;${t("یادداشت همراه این پیام به مدل تنظیم‌شده ارسال می‌شود", "Note sent to the configured model with this message")} · ${safe(selectedMemory.text)}&lt;/bdi&gt;${button("memory-unselect", t("برداشتن یادداشت", "Remove selected note"))}&lt;/div&gt;` : ""} |
| 555 | &lt;div class="controls"&gt;${button("codex-draft", t("دستور Codex", "Codex prompt"), "textbtn")}&lt;/div&gt; |
| 557 | &lt;textarea id="codex-preview" dir="auto" readonly&gt;${safe(codexDraft)}&lt;/textarea&gt; |
| 558 | &lt;div class="controls"&gt;${button("codex-use", t("جایگزینی پیش‌نویس", "Replace draft"))} |
| 559 | ${button("codex-dismiss", t("بستن", "Close"))}&lt;/div&gt;&lt;/section&gt;` : ""} |
| 562 | &lt;div id="attachments"&gt;${files.map((f, i) =&gt; `&lt;span class="chip"&gt;&lt;bdi&gt;${safe(f.name)}&lt;/bdi&gt;${button("remove-" + i, icon("close"), "remove")}&lt;/span&gt;`).join("")}&lt;/div&gt; |
| 563 | &lt;div class="tools"&gt;${button("attach", icon("attach"), "iconbtn")}&lt;input type="file" multiple id="file" hidden&gt;${button("save-draft", icon("layers") + t("ذخیرهٔ پیش‌نویس", "Save draft"), "textbtn")} |
| 564 | ${button("voice", icon("wave") + label("voice"), "voicebtn")}&lt;button type="submit" class="primary send" ${(connected &#124;&#124; (!review &amp;&amp; session &amp;&amp; (adaptiveIntent(draft) &#124;&#124; businessIntent(draft)))) &amp;&amp; !sending ? "" : "disabled"} aria-label="${t("ارسال", "Send")}"&gt;${icon("send")}&lt;/button&gt;&lt;/div&gt;&lt;/form&gt; |
| 565 | ${textRun ? button("chat-stop", t("توقف پاسخ", "Stop response")) : ""} |
| 567 | ? button("chat-retry", t("تلاش دوباره برای همین پیام", "Retry this message")) : ""} |
| 572 | &lt;div class="shortcuts"&gt;${["history", "projects", "memory", "files", "gallery"].map((k) =&gt; button("tab-" + k, icon(glyph[k]) + "&lt;span&gt;" + label(k) + "&lt;/span&gt;", "shortcut")).join("")}&lt;/div&gt;&lt;/aside&gt;&lt;/div&gt;`; |
| 582 | return `&lt;details class="stack"&gt;&lt;summary&gt;${t("راهنمای آمادگی Safari در iPhone", "iPhone Safari readiness checklist")}&lt;/summary&gt; |
| 608 | return button("mic", crystalIcon("speech") + `&lt;span class="voice-mic-label"&gt;${caption}&lt;/span&gt;`, |
| 627 | &lt;form id="business-command"&gt; |
| 629 | &lt;textarea id="business-draft" rows="1" maxlength="4000" dir="auto" placeholder="${t("مثال: گزارش مالی هفتگی","Example: weekly business report")}" aria-label="${t("فرمان متنی","Text command")}"&gt;${safe(businessDraft)}&lt;/textarea&gt; |
| 634 | &lt;span id="voice-edit" hidden&gt;${button("voice-edit-transcript",t("ویرایش متن فرمان","Edit command text"))}&lt;/span&gt; |
| 637 | ${textRun ? button("chat-stop",t("توقف پاسخ","Stop response")) : ""} |
| 666 | ${review ? button("sample", icon("wave") + t("پخش نمونهٔ انگلیسی", "Play voice sample"), "mic-check") : ""} |
| 667 | ${flagship ? "" : button("main", icon("chat") + t("گفت‌وگوی متنی", "Text chat"), "voice-text-control")} |
| 681 | ${!review &amp;&amp; canCapture ? button("voice-dictate", t("گفتار برای بازبینی", "Dictate for review")) : ""} |
| 682 | ${voiceConnected() &amp;&amp; canCapture ? button("mic-continuous", t("گفت‌وگوی صوتی پیوسته", "Continuous voice"), "outline") : ""} |
| 683 | ${session &amp;&amp; !review ? button("voice-readiness", t("بررسی پشتیبانی محلی فارسی", "Check local Persian support"), "outline", voiceReadiness?.pending &#124;&#124; Boolean(voiceRun) &#124;&#124; audioOpening) : ""} |
| 695 | &lt;span id="voice-edit" hidden&gt;${button("voice-edit-transcript", t("ویرایش در گفت‌وگوی متنی", "Edit in text chat"))}&lt;/span&gt; |
| 696 | &lt;span id="voice-retry" hidden&gt;${button("voice-retry-transcript", t("ارسال دوبارهٔ همین متن", "Retry this transcript"))}&lt;/span&gt; |
| 697 | ${session?.role === "creator" ? button("voice-use-image", |
| 701 | &lt;div class="voice-tools"&gt;${session &amp;&amp; !review ? voiceChecklist() : ""}${review ? `&lt;details class="voice-review-modes" ${flagship ? "" : "open"}&gt;&lt;summary&gt;${t("آزمایش حالت‌های حرکت", "Test motion states")}&lt;/summary&gt; |
| 703 | .map((key) =&gt; `&lt;button type="button" data-action="demo-${key}" aria-pressed="${key === demoState}"&gt;${stateLabel(key)}&lt;/button&gt;`) |
| 753 | const dictate = stage.querySelector('[data-action="voice-dictate"]'); |
| 759 | const b = stage.querySelector('[data-action="' + action + '"]'); |
| 817 | ? button("memory-edit-" + item.id, t("ویرایش", "Edit"), "outline") + |
| 818 | button("memory-delete-" + item.id, t("حذف", "Delete"), "outline") + |
| 819 | (session?.chatAvailable ? button("memory-share-" + item.id, t("انتخاب برای پیام بعدی", "Select for next message"), "outline") : "") |
| 821 | ? button("document-view-" + item.id, t("پیش‌نمایش", "Preview"), "outline") + |
| 823 | button("document-delete-" + item.id, t("حذف", "Delete"), "outline") |
| 824 | : tab === "history" &#124;&#124; tab === "projects" ? button("open-item-" + i, icon("arrow") + t("باز کردن", "Open"), "outline") : ""} |
| 825 | ${tab === "history" ? button("draft-export-" + i, t("دریافت سند", "Download document"), "outline") : ""} |
| 826 | ${privateProjects() &amp;&amp; projectIds.has(item.name) ? button("project-tasks-" + i, t("وظایف", "Tasks"), "outline") : ""}&lt;/div&gt;`, |
| 836 | ${dueReminders.map(({ id, project, title, due }) =&gt; `&lt;div class="work-row"&gt;&lt;bdi&gt;${safe(project)} · ${safe(title)}&lt;/bdi&gt;&lt;bdi&gt;${safe(reminderDate(due))}&lt;/bdi&gt;${button("reminder-ack-" + id, t("دیدم", "Acknowledge"))}&lt;/div&gt;`).join("")} |
| 846 | ${button("task-edit-" + task.id, t("ویرایش عنوان", "Edit title"), "outline", busy)} |
| 849 | ${!completed ? button("workflow-followup-" + task.id, t("زمان‌بندی پیگیری", "Schedule follow-up"), "outline", busy) : ""} |
| 850 | ${button("task-toggle-" + task.id, completed ? t("بازگشایی", "Reopen") : t("تکمیل", "Complete"), "outline", busy)} |
| 851 | ${completed ? "" : button("reminder-edit-" + task.id, t("تنظیم یادآور", "Set reminder"))} |
| 852 | ${task.due === null ? "" : button("reminder-cancel-" + task.id, t("لغو یادآور", "Cancel reminder"), "outline", busy)}&lt;/div&gt; |
| 854 | &lt;label class="field"&gt;&lt;input id="reminder-due" type="datetime-local" value="${safe(reminderInput)}" aria-label="${t("زمان محلی یادآور", "Reminder local time")}"&gt;&lt;/label&gt; |
| 855 | ${button("reminder-save", t("ذخیرهٔ یادآور", "Save reminder"), "outline", busy)} |
| 856 | ${button("reminder-close", t("انصراف", "Close reminder editor"))}&lt;/div&gt;`}`; |
| 861 | ${session.chatAvailable &amp;&amp; (session.customer &#124;&#124; session.role === "creator") ? button("task-project-chat", t("گفت‌وگوی پروژه", "Project conversation"), "outline", sending) : ""} |
| 862 | &lt;div class="controls"&gt;${button("tasks-close", t("بستن وظایف", "Close tasks"), "outline")} |
| 863 | &lt;label class="field"&gt;&lt;input id="task-title" dir="auto" maxlength="200" value="${safe(input)}" aria-label="${t("عنوان وظیفه", "Task title")}" placeholder="${t("عنوان وظیفه", "Task title")}"&gt;&lt;/label&gt; |
| 864 | ${button("task-add", editId ? t("ذخیرهٔ عنوان", "Save title") : t("افزودن وظیفه", "Add task"), "outline", busy)} |
| 865 | ${editId ? button("task-edit-cancel", t("انصراف", "Cancel"), "outline", busy) : ""}&lt;/div&gt; |
| 875 | if (!workflowState) return button("workflow-open", t("خلاصه‌های زمان‌بندی‌شده", "Scheduled summaries")); |
| 887 | ${button("workflow-ack-" + notice.id, t("دیدم", "Acknowledge"))}&lt;/div&gt;`).join("")}&lt;/div&gt;` : ""} |
| 890 | ${button("workflow-reset", t("انتخاب خلاصهٔ پروژه", "Switch to project summary"))}` : ""} |
| 891 | &lt;label&gt;${t("پروژه", "Project")} &lt;select id="workflow-project" ${workflowTask ? "disabled" : ""}&gt; |
| 894 | &lt;label class="field"&gt;&lt;input id="workflow-due" type="datetime-local" aria-label="${t("زمان شروع", "Start time")}"&gt;&lt;/label&gt; |
| 895 | &lt;select id="workflow-cadence" aria-label="${t("تکرار", "Repeat")}" &gt; |
| 899 | ${workflowTask ? "" : `&lt;label&gt;&lt;input id="workflow-notify" type="checkbox"&gt; ${t("اعلان در فضای کار", "Notify in Workspace")}&lt;/label&gt;`} |
| 900 | ${button("workflow-schedule", workflowTask ? t("زمان‌بندی پیگیری", "Schedule follow-up") : t("زمان‌بندی خلاصه", "Schedule summary"), "outline", !projects.length)} |
| 901 | ${button("workflow-refresh", t("تازه‌سازی", "Refresh"))} |
| 902 | ${button("workflow-pause", workflowState.paused ? t("ازسرگیری اجرا", "Resume jobs") : t("توقف اجرا", "Pause jobs"))} |
| 903 | ${workflowState.workflows.some(({ status }) =&gt; status !== "scheduled") ? button("workflow-clear", t("پاک‌کردن سوابق پایان‌یافته", "Clear finished history")) : ""} |
| 910 | ${job.status === "scheduled" ? button("workflow-cancel-" + job.id, t("لغو", "Cancel")) : ""} |
| 937 | &lt;textarea readonly rows="8" dir="auto" aria-label="${t("متن فایل", "File contents")}"&gt;${safe(documentPreview.text)}&lt;/textarea&gt;&lt;/label&gt;` |
| 939 | ${canOcr ? `&lt;form id="document-ocr" class="controls"&gt; |
| 940 | &lt;label&gt;${t("زبان OCR", "OCR language")} &lt;select name="language"&gt;${ocr.languages.map((language) =&gt; |
| 942 | &lt;label&gt;${t("جست‌وجو در متن استخراج‌شده", "Search extracted text")} &lt;input name="query" dir="auto" maxlength="120"&gt;&lt;/label&gt; |
| 950 | ${ocrResult.passages.length ? button("document-ocr-download", t("دانلود متن استخراج‌شده", "Download extracted text"), "outline") : ""} |
| 953 | ? button("document-vision", t("پیش‌نمایش در بینایی جارویس", "Preview in JARVIS Vision")) : ""} |
| 955 | &lt;label&gt;${t("انتقال فایل به", "Move file to")} &lt;select id="document-destination"&gt; |
| 959 | ${button("document-move", t("انتقال", "Move"), "outline", !projectIds.size)} |
| 962 | &lt;label class="field"&gt;&lt;input id="document-question" maxlength="500" dir="auto" value="${safe(documentQuestion)}" aria-label="${t("پرسش دربارهٔ سند", "Document question")}" placeholder="${t("پرسش اختیاری دربارهٔ سند", "Optional document question")}"&gt;&lt;/label&gt; |
| 963 | &lt;label&gt;${t("مقایسه با", "Compare with")} &lt;select id="document-compare"&gt; |
| 966 | ${button("document-analyze", t("یافتن بخش‌های مرتبط و آمار", "Find passages and statistics"))} |
| 978 | return `&lt;form id="workspace-search" class="controls" aria-busy="${Boolean(workspaceSearch?.busy)}"&gt; |
| 979 | &lt;label class="field"&gt;&lt;input name="query" type="search" dir="auto" maxlength="120" required |
| 982 | ${workspaceSearch?.results ? button("workspace-search-clear", t("بستن نتایج", "Clear results"), "outline") : ""} |
| 987 | ${button("workspace-result-" + i, t("باز کردن", "Open"), "outline")}&lt;/div&gt;`).join("")}&lt;/section&gt;` : ""} |
| 1014 | button("tab-" + k, label(k))).join("")}&lt;/div&gt;` : ""} |
| 1021 | &lt;div class="controls"&gt;&lt;label class="field"&gt;${icon("search")}&lt;input type="search" id="search" aria-label="${t("جست‌وجو", "Search")}" value="${safe(query)}" placeholder="${t("جست‌وجو", "Search")}"&gt;&lt;/label&gt; |
| 1022 | &lt;select id="project-filter" aria-label="${t("پروژهٔ انتخابی", "Active project")}"&gt;&lt;option value=""&gt;${t("همهٔ پروژه‌ها", "All projects")}&lt;/option&gt;${projects.map((n) =&gt; `&lt;option ${n === activeProject ? "selected" : ""}&gt;${safe(n)}&lt;/option&gt;`).join("")}&lt;/select&gt;&lt;/div&gt; |
| 1023 | ${add ? `&lt;div class="controls"&gt;&lt;label class="field"&gt;&lt;input id="item-name" dir="auto" maxlength="${privateProjects() ? 120 : 500}" value="${safe(editing?.text ?? "")}" placeholder="${tab === "projects" ? t("نام پروژه", "Project name") : t("یادداشت حافظه", "Memory note")}" aria-label="${label(tab)}"&gt;&lt;/label&gt;${button("add-item", icon("layers") + (editing ? t("ذخیره", "Save") : t("افزودن", "Add")))} |
| 1024 | ${workspaceMemory() ? `&lt;label&gt;${t("نوع", "Type")} &lt;select id="memory-kind"&gt;${Object.entries(memoryKinds()).filter(([kind]) =&gt; !["conversation", "organization"].includes(kind)).map(([kind, name]) =&gt; `&lt;option value="${kind}" ${editing?.kind === kind ? "selected" : ""}&gt;${name}&lt;/option&gt;`).join("")}&lt;/select&gt;&lt;/label&gt; |
| 1025 | &lt;label&gt;&lt;input id="memory-eligible" type="checkbox" ${editing?.contextAllowed ? "checked" : ""}&gt; ${t("مجاز برای جست‌وجوی حافظه", "Allow relevant retrieval")}&lt;/label&gt;` : ""} |
| 1026 | ${editing ? button("memory-cancel", t("انصراف", "Cancel"), "outline") : ""} |
| 1029 | &lt;select id="memory-context-days"&gt;&lt;option value=""&gt;${t("همهٔ زمان‌ها", "Any time")}&lt;/option&gt; |
| 1032 | &lt;input type="file" id="memory-import-file" accept=".json,application/json" hidden&gt; |
| 1033 | ${button("memory-import", t("وارد کردن حافظهٔ خصوصی", "Import private memory"), "outline")} |
| 1034 | ${visibleNotes().length ? button("memory-csv", t("دریافت جدول CSV", "Download CSV"), "outline") : ""}` : ""}&lt;/div&gt;` : ""} |
| 1035 | ${workspaceDocuments() ? `${loadedDocumentScope !== memoryScope() &#124;&#124; privateDocuments === null ? "" : `&lt;input type="file" id="private-document" accept=".txt,.md,.csv,${documentFormats.read.map((kind) =&gt; kind === "jpeg" ? ".jpg,.jpeg" : "." + kind).join(",").replace(/^$/u, ".txt")}" hidden&gt; |
| 1036 | ${button("document-upload", icon("attach") + t("ذخیرهٔ فایل خصوصی", "Save private file"))}`} |
| 1038 | : ["files", "gallery"].includes(tab) ? `&lt;input type="file" id="workspace-file" multiple hidden ${tab === "gallery" ? 'accept="image/png,image/jpeg,image/webp"' : ""}&gt;${button("pick-file", icon("attach") + t("انتخاب فایل محلی", "Choose local file"))}` : ""} |
| 1053 | ? button("connector-read", t("خواندن تعداد پروژه‌ها", "Read project count")) + |
| 1054 | button("connector-revoke", t("لغو دسترسی", "Revoke access")) |
| 1055 | : button("connector-grant", t("اجازهٔ خواندن تعداد پروژه‌ها", "Allow reading project count"))}&lt;/div&gt; |
| 1072 | ? button("mcp-probe", t("بررسی اتصال", "Check connection")) + |
| 1073 | button("mcp-revoke", t("لغو دسترسی", "Revoke access")) |
| 1074 | : button("mcp-grant", t("اجازهٔ بررسی اتصال", "Allow connection check"))}&lt;/div&gt; |
| 1117 | const redeem = session?.role === "member" ? `&lt;form id="plan-redeem" class="surface stack"&gt; |
| 1119 | &lt;input name="code" type="password" dir="ltr" required minlength="43" maxlength="43" autocomplete="off"&gt;&lt;/label&gt; |
| 1140 | ${button("month", t("ماهانه", "Monthly"), period === "month" ? "on" : "")} |
| 1141 | ${button("year", t("سالانه", "Annual"), period === "year" ? "on" : "")}&lt;/div&gt; |
| 1165 | ${button("studio-refresh", t("به‌روزرسانی", "Refresh"), "outline", Boolean(studioPending))} |
| 1166 | ${data ? `&lt;details&gt;&lt;summary&gt;${t("دسترسی تصویر، ویدئو، صدا و موسیقی", "Image, video, audio and music availability")}&lt;/summary&gt; |
| 1177 | return `&lt;details&gt;&lt;summary&gt;${image ? t("ویرایش تصویر", "Edit image") : video ? t("ویرایش ویدئو", "Edit video") : t("ویرایش صدا", "Edit audio")}&lt;/summary&gt; |
| 1178 | &lt;form class="controls" data-media-edit="${capability}"&gt; |
| 1179 | &lt;label&gt;${t("منبع خصوصی", "Private source")} &lt;select name="source" required&gt;${choices}&lt;/select&gt;&lt;/label&gt; |
| 1180 | &lt;label&gt;${t("قالب خروجی", "Output format")} &lt;select name="format"&gt;${formats.map((format) =&gt; `&lt;option&gt;${format}&lt;/option&gt;`).join("")}&lt;/select&gt;&lt;/label&gt; |
| 1181 | ${image ? `&lt;label&gt;${t("عرض", "Width")} &lt;input name="width" type="number" value="320" min="2" max="640" step="2" required&gt;&lt;/label&gt; |
| 1182 | &lt;label&gt;${t("ارتفاع", "Height")} &lt;input name="height" type="number" value="240" min="2" max="640" step="2" required&gt;&lt;/label&gt; |
| 1183 | &lt;label&gt;&lt;input type="checkbox" name="crop"&gt; ${t("برش از مرکز", "Center crop")}&lt;/label&gt;` |
| 1184 | : `&lt;label&gt;${t("شروع به ثانیه", "Start in seconds")} &lt;input name="start" type="number" value="0" min="0" max="600" step="0.25" required&gt;&lt;/label&gt; |
| 1185 | &lt;label&gt;${t("مدت به ثانیه", "Duration in seconds")} &lt;input name="duration" type="number" value="3" min="0.25" max="${video ? 12 : 20}" step="0.25" required&gt;&lt;/label&gt; |
| 1186 | ${video ? `&lt;label&gt;${t("ویدئوی دوم همان پروژه", "Second clip in the same project")} &lt;select name="secondSource"&gt;&lt;option value=""&gt;${t("بدون ترکیب", "No composition")}&lt;/option&gt;${choices}&lt;/select&gt;&lt;/label&gt; |
| 1187 | ${data.registry.localCaptions ? `&lt;label&gt;${t("زیرنویس ثابت", "Burned-in caption")} &lt;input name="caption" dir="auto" maxlength="120"&gt;&lt;/label&gt; |
| 1188 | &lt;label&gt;${t("آغاز زیرنویس در خروجی", "Caption start within output")} &lt;input name="captionFrom" type="number" min="0" max="12" step="0.1"&gt;&lt;/label&gt; |
| 1189 | &lt;label&gt;${t("پایان زیرنویس در خروجی", "Caption end within output")} &lt;input name="captionUntil" type="number" min="0" max="12" step="0.1"&gt;&lt;/label&gt;` : ""}` |
| 1190 | : `&lt;label&gt;${t("ضریب بلندی", "Volume multiplier")} &lt;input name="gain" type="number" value="1" min="0" max="2" step="0.1" required&gt;&lt;/label&gt;`}`} |
| 1193 | ${selected ? `&lt;form id="studio-media" class="stack"&gt; |
| 1194 | &lt;label&gt;${t("مسیر تولید", "Generation route")} &lt;select id="studio-provider"&gt; |
| 1197 | &lt;label&gt;${t("درخواست تولید", "Generation prompt")} &lt;textarea name="prompt" dir="auto" maxlength="2000" required&gt;${safe(studioRequest?.payload.prompt ?? "")}&lt;/textarea&gt;&lt;/label&gt; |
| 1198 | &lt;label&gt;${t("قالب", "Format")} &lt;select name="format"&gt;${selected.formats.map((format) =&gt; `&lt;option&gt;${safe(format)}&lt;/option&gt;`).join("")}&lt;/select&gt;&lt;/label&gt; |
| 1203 | ${formats.length &amp;&amp; data.sources.length ? `&lt;form id="studio-create" class="controls"&gt; |
| 1204 | &lt;label&gt;${t("سند منبع", "Source document")} &lt;select name="source"&gt;${data.sources.map((file) =&gt; |
| 1206 | &lt;label&gt;${t("قالب", "Format")} &lt;select name="format"&gt;${formats.map((format) =&gt; |
| 1215 | ${data ? `&lt;label&gt;${t("نمای استودیو", "Studio view")} &lt;select id="studio-job-view"&gt; |
| 1228 | ? button("studio-cancel-" + job.id, t("لغو", "Cancel")) |
| 1229 | : button("studio-delete-" + job.id, t("حذف", "Delete"))} |
| 1230 | ${job.state === "failed" &amp;&amp; job.attempts &lt; 2 ? button("studio-retry-" + job.id, t("تلاش دوباره", "Retry")) : ""} |
| 1274 | ${button("skills-load", t("خواندن فهرست مهارت‌ها", "Read skill inventory"))} |
| 1280 | ${skill.digest &amp;&amp; skill.status === "eligible" ? button("skill-review-" + safe(skill.id), t("بازبینی نسخهٔ پین‌شده", "Review pinned revision")) : ""}&lt;/div&gt;`).join("")} |
| 1283 | ${item.revoked ? "" : button("skill-revoke-" + safe(item.skill), t("لغو بازبینی", "Revoke review"))}&lt;/div&gt;`).join("")}`; |
| 1302 | ${button("guardian-pause-all", t("توقف اضطراری همهٔ عملیات تحت نگهبان", "Emergency pause all guarded operations"), |
| 1306 | ${button("guardian-" + (paused ? "resume-" : "pause-") + id, actions[paused ? "resume" : "pause"])}&lt;/div&gt;`).join("")} |
| 1317 | ${button("registration-issue", t("ایجاد کد ثبت‌نام", "Create registration code"))} |
| 1318 | ${issuedInvite ? `&lt;label&gt;${t("کد جدید", "New code")} &lt;input dir="ltr" readonly value="${safe(issuedInvite)}"&gt;&lt;/label&gt; |
| 1319 | ${button("registration-hide", t("پنهان کردن کد", "Hide code"))}` : ""} |
| 1321 | &lt;span&gt;${date(expires)}&lt;/span&gt;${button("registration-revoke-" + safe(ref), t("لغو کد", "Revoke code"))}&lt;/div&gt;`).join("")} |
| 1385 | &lt;form id="admin-plan-issue" class="controls"&gt; |
| 1386 | &lt;label&gt;${t("نام حساب عضو", "Member account")} &lt;input name="account" maxlength="48" dir="ltr" required&gt;&lt;/label&gt; |
| 1387 | &lt;label&gt;${t("طرح", "Plan")} &lt;select name="plan"&gt;&lt;option value="free"&gt;Free&lt;/option&gt;&lt;option value="pro"&gt;Pro&lt;/option&gt;&lt;option value="ultra"&gt;Ultra&lt;/option&gt;&lt;/select&gt;&lt;/label&gt; |
| 1388 | &lt;label&gt;${t("دوره", "Term")} &lt;select name="term"&gt;&lt;option value="monthly"&gt;${t("ماهانه","Monthly")}&lt;/option&gt;&lt;option value="annual"&gt;${t("سالانه","Annual")}&lt;/option&gt;&lt;/select&gt;&lt;/label&gt; |
| 1389 | &lt;label&gt;${t("تاریخ پایان (UTC)", "End date (UTC)")} &lt;input name="date" type="date" required&gt;&lt;/label&gt; |
| 1395 | ${!row.redeemed &amp;&amp; !row.revoked &amp;&amp; row.expires &gt; Date.now() ? button("plan-revoke-" + row.ref, t("ابطال کد طرح", "Revoke plan code")) : ""}&lt;/div&gt;`).join("")} |
| 1440 | const filters = `&lt;form id="admin-report-filter" class="controls"&gt; |
| 1441 | &lt;label&gt;${t("دورهٔ گزارش (UTC)", "Reporting period (UTC)")} &lt;select name="period"&gt; |
| 1444 | &lt;label&gt;${t("از", "From")} &lt;input name="from" type="date" value="${safe(qs.get("from") ?? "")}"&gt;&lt;/label&gt; |
| 1445 | &lt;label&gt;${t("تا", "To")} &lt;input name="to" type="date" value="${safe(qs.get("to") ?? "")}"&gt;&lt;/label&gt;&lt;/div&gt; |
| 1465 | ${button("admin-report-print", t("چاپ گزارش", "Print report"))}&lt;/div&gt; |
| 1552 | ${routes.length ? button("provider-" + (paused ? "resume-" : "pause-") + provider, |
| 1562 | ${button("model-probe", t("بررسی درگاه بدون استنتاج", "Check Gateway without inference"))} |
| 1585 | ${route.eligible ? button("model-" + (route.paused ? "resume-" : "pause-") + route.id, route.paused ? t("ازسرگیری", "Resume") : t("توقف", "Pause")) : ""}&lt;/div&gt;`).join("")}`; |
| 1589 | ${sections.map(([id, caption], i) =&gt; button("admin-section-" + id, icon(["core","user","plan","key","wave","shield","memory","clock","layers"][i]) + caption)).join("")}&lt;/div&gt;&lt;/aside&gt;` : ""} |
| 1592 | ${users ? `&lt;form id="admin-account-search" class="controls"&gt;&lt;label&gt;${t("جست‌وجوی حساب", "Search accounts")} |
| 1593 | &lt;input type="search" name="query" maxlength="48" value="${safe(accountQuery)}"&gt;&lt;/label&gt; |
| 1604 | ${button("revoke-member-" + u.name, t("ابطال نشست‌ها", "Revoke sessions"))} |
| 1605 | ${button("guardian-" + (u.state === "suspended" ? "restore-" : "suspend-") + u.name, |
| 1607 | ${button("guardian-revoke-" + u.name, t("ابطال دائمی حساب", "Permanently revoke account"))} |
| 1608 | &lt;form class="operator-recovery" method="post" action="/api/admin/recovery"&gt; |
| 1609 | &lt;input type="hidden" name="csrf" value="${safe(session.csrf)}"&gt; |
| 1610 | &lt;input type="hidden" name="account" value="${safe(u.name)}"&gt; |
| 1611 | &lt;input type="hidden" name="verified" value="yes"&gt; |
| 1614 | ${commandCenter?.next ? button("admin-accounts-next", t("صفحهٔ بعد", "Next page"), "outline") : ""} |
| 1615 | ${accountAfter ? button("admin-accounts-first", t("صفحهٔ اول", "First page"), "outline") : ""} |
| 1624 | function flagshipLink(action, glyph, text, selected = false) { |
| 1625 | return `&lt;button type="button" class="xvi-crystal xvi-link" data-action="${action}"${selected ? ' aria-current="page"' : ""}&gt; |
| 1651 | ${flagshipLink("monitor", "tools", t("ابزارها", "Tools"))} |
| 1652 | ${creator ? flagshipLink("studio-video", "video", t("ویدئو", "Video")) : ""} |
| 1653 | ${creator ? flagshipLink("vision", "image", t("تصویر", "Image")) : ""} |
| 1654 | ${flagshipLink("tab-projects", "projects", label("projects"))} |
| 1655 | ${creator ? flagshipLink("studio", "studio", t("استودیو", "Studio")) : ""} |
| 1656 | ${flagshipLink("tab-skills", "skills", label("skills"))} |
| 1657 | ${flagshipLink("tab-memory", "memory", label("memory"))} |
| 1677 | flagshipLink(routeAction(id), routes[id].glyph, label(routes[id].label ?? id), id === current)).join(""); |
| 1684 | &lt;button type="button" class="scrim ${drawer ? "open" : ""}" data-action="menu" aria-label="${t("بستن منو", "Close menu")}"&gt;&lt;/button&gt; |
| 1686 | ${button("menu", icon("close"), "iconbtn drawerclose")} |
| 1689 | &lt;details class="xvi-more" open&gt;&lt;summary&gt;${t("بخش‌های بیشتر", "More sections")}&lt;/summary&gt; |
| 1694 | ${button("logout", icon("logout") + t("خروج", "Sign out"), "xvi-crystal xvi-signout")} |
| 1707 | ${button("menu", icon("menu"), "iconbtn mobilemenu")} |
| 1708 | &lt;button type="button" class="xvi-top-chat" data-action="assistant-chat" aria-label="${t("گفت‌وگوی متنی", "Text chat")}"&gt;${icon("chat")}&lt;span&gt;${t("متن", "Text")}&lt;/span&gt;&lt;/button&gt; |
| 1725 | if (page !== "admin" &amp;&amp; app.querySelector("[data-action=bootstrap-load]")) bootstrapUI.clear(); |
| 1726 | if ((page !== "monitor" &amp;&amp; app.querySelector("[data-action=device-refresh]")) &#124;&#124; |
| 1727 | (page !== "admin" &amp;&amp; app.querySelector("[data-action=device-grant]"))) deviceUI.clear(); |
| 1801 | .querySelectorAll(`[data-action="${action}"]`) |
| 2665 | app.querySelector('nav [data-action="main"]')?.click(); |
| 2668 | app.querySelector('nav [data-action="' + routeAction(routeFor("workspace", targetTab)) + '"]')?.click(); |
| 2671 | app.querySelector(`nav [data-action="${destination}"]`)?.click(); |
| 2819 | app.querySelector('nav [data-action="vision"]')?.click(); |
| 2836 | app.querySelector('nav [data-action="main"]')?.click(); |
| 2849 | app.querySelector('[data-action="voice-readiness"]')?.focus(); |
| 3452 | app.querySelector('nav [data-action="main"]')?.click(); |
| 3460 | ? "#conversation :is([data-action=routing-load], #routing-mode)" : "#draft"; |
| 3479 | app.querySelector('[data-action="' + action + '"]')?.focus({ preventScroll: true }); |
| 3684 | app.querySelector('[data-action="chat-retry"]')?.remove(); |
| 3731 | const control = app.querySelector('[data-action="memory-import"]'); |
| 3920 | else if (page === "admin") app.querySelector('nav [data-action="admin"]')?.click(); |
| 4004 | app.querySelector('nav [data-action="main"]')?.click(); |
| 4008 | app.querySelector('nav [data-action="' + routeAction(view) + '"]')?.click(); |

## web/bootstrap.js

| Line | Declaration |
| ---: | --- |
| 30 | ${button("bootstrap-load", t("بارگیری بسته", "Load package"), "outline", busy)} |
| 35 | &lt;label class="field document-preview"&gt;&lt;textarea id="bootstrap-json" rows="12" dir="ltr" |
| 38 | ${button("bootstrap-import", t("انتخاب فایل JSON", "Choose JSON file"), "outline", busy)} |
| 39 | &lt;input id="bootstrap-file" type="file" accept=".json,application/json" hidden&gt; |
| 40 | ${button("bootstrap-save", t("جایگزینی بسته", "Replace package"), "outline", busy)} |
| 48 | ${button("bootstrap-skill-" + (skill.active ? "disable-" : "approve-") + skill.id, |

## web/business.js

| Line | Declaration |
| ---: | --- |
| 19 | const options = (map, selected) =&gt; Object.entries(map).map(([id,caption]) =&gt; option(id,caption,selected)).join(""); |
| 66 | const form = (operation, contents, caption) =&gt; `&lt;form class="stack" data-business-operation="${operation}"&gt;${contents} |
| 68 | const text = (name, caption, limit = 120) =&gt; `&lt;label&gt;${caption}&lt;input name="${name}" maxlength="${limit}" required dir="auto"&gt;&lt;/label&gt;`; |
| 69 | const select = (name, caption, items) =&gt; `&lt;label&gt;${caption}&lt;select name="${name}"&gt;${items}&lt;/select&gt;&lt;/label&gt;`; |
| 74 | const panel = (name, label, body) =&gt; `&lt;details id="business-${name}" class="business-glass business-detail" data-business-panel&gt; |
| 113 | organizations.map(item =&gt; option(item.id,item.name,org)).join("")) : ""; |
| 116 | ${button("business-refresh",t("به‌روزرسانی","Refresh"),"outline",busy)}&lt;/div&gt;`; |
| 117 | const creation = `&lt;details ${organizations.length ? "" : "open"}&gt; |
| 120 | currencies.map(code =&gt; option(code,code)).join("")),t("ایجاد سازمان","Create organization"))}&lt;/details&gt;`; |
| 123 | &lt;details class="business-context business-glass" id="business-context" data-business-panel ${formats &amp;&amp; !organizations.length &amp;&amp; !busy ? "open" : ""}&gt; |
| 142 | return button(key === "projects" ? "tab-projects" : "business-jump-"+key, artwork, "business-glass business-dock-key"); |
| 162 | ${button("tab-projects",t("باز کردن پروژه‌ها","Open projects"),"outline")}&lt;/section&gt; |
| 187 | ${select("snapshot",t("نسخهٔ گزارش","Report snapshot"),option("",t("گزارش جاری","Current report"),snapshot)+ |
| 188 | (r.history ?? []).map(row=&gt;option(row.id,time(row.recorded),snapshot)).join(""))} |
| 192 | ${r.schedule ? button("business-cancel-schedule",t("لغو زمان‌بندی","Cancel schedule")) : ""}`); |
| 195 | ${quickKinds.map(kind =&gt; button("business-entry-"+kind, businessIcon(glyphs[kind]) + |
| 200 | option("",t("بدون پروژه","No project"),r.organization.project) + (r.availableProjects ?? []).map(row =&gt; option(row.id,row.name,r.organization.project)).join("")), |
| 203 | ${form("entry", select("kind",t("نوع","Type"),kinds.map(kind=&gt;option(kind,map[kind])).join("")) + |
| 204 | `&lt;label&gt;${t("تاریخ","Date")}&lt;input type="date" name="date" value="${new Date().toISOString().slice(0,10)}" required&gt;&lt;/label&gt; |
| 206 | &lt;input name="amount" inputmode="decimal" maxlength="14" dir="ltr" required&gt;&lt;/label&gt;` + |
| 210 | ${!row.settled &amp;&amp; ["receivable","payable"].includes(row.kind) ? button("business-settle-"+row.id,t("ثبت تسویه","Mark settled"),"outline",busy) : ""}&lt;/div&gt;`).join("")} |
| 214 | ${form("import", select("source",t("منبع","Source"),sources.map(key=&gt;option(key,sourceMap[key])).join(""))+ |
| 215 | `&lt;label&gt;${t("فایل خصوصی","Private file")}&lt;input type="file" name="file" accept="${(formats?.import ?? ["csv"]).map(name=&gt;"."+name).join(",")}" required&gt;&lt;/label&gt;`+ |
| 216 | `&lt;label&gt;&lt;input type="checkbox" name="consent" required&gt; ${t("مجاز به ورود این داده هستم.","I am authorized to import these records.")}&lt;/label&gt;`, |
| 230 | ${form("widgets",Object.entries(views).map(([key,caption])=&gt;`&lt;label&gt;&lt;input type="checkbox" name="widgets" value="${key}" ${selected.includes(key) ? "checked" : ""}&gt; ${caption}&lt;/label&gt;`).join(""), |
| 233 | ${button("business-memory",t("ذخیرهٔ خلاصه در حافظهٔ خصوصی","Save summary to private memory"),"outline",busy)} |
| 234 | ${button("business-approved-skills",t("دیدن مهارت‌های تأییدشدهٔ من","Show my approved skills"),"outline",busy)} |

## web/devices.js

| Line | Declaration |
| ---: | --- |
| 37 | ${button("device-refresh", t("بررسی دستگاه‌ها", "Check devices"), "outline", busy)} |
| 38 | ${busy ? button("device-stop", t("توقف انتظار", "Stop waiting")) : ""} |
| 50 | ? button("device-describe-" + row.id, t("جزئیات", "Details"), "outline", busy &#124;&#124; !node) |
| 51 | : button("device-accept-" + row.id, row.notificationOffered ? t("پذیرش خواندن و اعلان آزمایشی", "Allow inventory reading and a test notification") : t("اجازهٔ خواندن", "Allow inventory reading"), "outline", busy) |
| 54 | ? button("device-preview-" + row.id, t("پیش‌نمایش اعلان", "Preview notification"), "outline", |
| 56 | ${button("device-decline-" + row.id, t("لغو دسترسی", "Revoke access"), "outline", busy)} |
| 64 | ${button("device-confirm", t("ارسال یک‌باره", "Send once"))} |
| 65 | ${button("device-cancel", t("انصراف", "Cancel"))}&lt;/div&gt;&lt;/section&gt;` : ""} |
| 72 | &lt;label class="field"&gt;&lt;input id="device-account" aria-label="${t("حساب مقصد", "Target account")}" maxlength="48"&gt;&lt;/label&gt; |
| 73 | &lt;label class="field"&gt;&lt;input id="device-id" aria-label="${t("شناسهٔ دستگاه", "Node ID")}" maxlength="128"&gt;&lt;/label&gt; |
| 74 | &lt;label class="field"&gt;&lt;input id="device-label" aria-label="${t("نام دستگاه", "Device label")}" maxlength="100"&gt;&lt;/label&gt; |
| 75 | &lt;label&gt;${t("روز اعتبار", "Days valid")} &lt;input id="device-days" type="number" value="7" min="1" max="30"&gt;&lt;/label&gt; |
| 76 | ${user().deviceActions ? `&lt;label&gt;&lt;input type="checkbox" id="device-notify"&gt; ${t("پیشنهاد مجوز اعلان آزمایشی", "Offer test notification permission")}&lt;/label&gt;` : ""} |
| 77 | ${button("device-grant", t("پیشنهاد مجوز", "Offer grant"))} |
| 78 | ${button("device-revoke", t("پس‌گرفتن مجوز", "Revoke grant"))} |

## web/guide.js

| Line | Declaration |
| ---: | --- |
| 90 | if (focusAction) root.querySelector(`[data-action="${focusAction}"]`)?.focus(); |
| 148 | ${button("guide-select-" + id, t("راهنمای ", "How to use ") + safe(name))}&lt;/li&gt;`; |
| 170 | &lt;div class="controls"&gt;${launch ? button("guide-try-" + selected, authRequired(selected) |
| 172 | ${canAsk() ? button("guide-ask-" + selected, t("از جارویس بپرسید", "Ask JARVIS")) : ""} |
| 173 | ${button("guide-back", t("بازگشت به فهرست", "Back to catalog"))}&lt;/div&gt; |
| 180 | if (step &lt; 0) return button("guide-restart", t("نمایش شروع سریع", "Show Quick Start")); |
| 185 | ${button("guide-select-" + id, t("باز کردن راهنمای مرحله", "Open this tutorial"))} |
| 186 | ${step &gt; 0 ? button("guide-prev", t("قبلی", "Back")) : ""} |
| 187 | ${button(step + 1 &lt; ids.length ? "guide-next" : "guide-skip", step + 1 &lt; ids.length ? t("بعدی", "Next") : t("پایان", "Done"))} |
| 188 | ${step + 1 &lt; ids.length ? button("guide-skip", t("رد کردن آموزش", "Skip onboarding")) : ""}&lt;/div&gt;&lt;/section&gt;`; |
| 191 | const unit = (question, answer) =&gt; `&lt;details&gt;&lt;summary&gt;${question}&lt;/summary&gt;&lt;p&gt;${answer}&lt;/p&gt;&lt;/details&gt;`; |
| 196 | &lt;input type="search" id="guide-search" dir="auto" maxlength="120" value="${safe(query)}"&gt; |
| 197 | &lt;label for="guide-filter"&gt;${t("نمایش فهرست", "Show entries")}&lt;/label&gt;&lt;select id="guide-filter"&gt; |
| 217 | ${button("guide-refresh", t("به‌روزرسانی وضعیت و نسخه‌ها", "Refresh status and versions"))}&lt;/section&gt;&lt;/div&gt;`; |
| 245 | if (action === "guide-skip") root.querySelector('[data-action="guide-restart"]')?.focus(); |
| 247 | root.querySelector('[data-action="guide-next"], [data-action="guide-prev"]')?.focus(); |

## web/meetings.js

| Line | Declaration |
| ---: | --- |
| 29 | ${!live &amp;&amp; item.state === "open" ? `&lt;form id="meeting-audio-start" class="stack"&gt; |
| 30 | &lt;label&gt;&lt;input name="audioConsent" type="checkbox" required&gt; ${t("همهٔ شرکت‌کنندگان با ضبط و نگهداری صدا موافقت کرده‌اند.", "All participants consented to recording and retaining audio.")}&lt;/label&gt; |
| 32 | ${live ? `&lt;div class="controls"&gt;${state === "recording" ? button("meeting-audio-pause", t("مکث ضبط", "Pause recording")) : ""} |
| 33 | ${state === "paused" ? button("meeting-audio-resume", t("ادامهٔ ضبط", "Resume recording")) : ""} |
| 34 | ${state !== "requesting" ? button("meeting-audio-stop", t("توقف ضبط", "Stop recording")) : ""} |
| 35 | ${button("meeting-audio-cancel", t("لغو و پاک کردن این ضبط", "Cancel and discard recording"))}&lt;/div&gt;` : ""} |
| 36 | ${validating ? button("meeting-audio-cancel-validation", t("لغو اعتبارسنجی", "Cancel validation")) : ""} |
| 40 | ${button("meeting-audio-refresh", t("به‌روزرسانی فهرست ضبط‌ها", "Refresh recordings"))} |
| 44 | ${row.bytes &amp;&amp; pipeline?.audioValidation ? button("meeting-audio-validate-" + row.id, |
| 46 | ${button("meeting-audio-delete-" + row.id, t("حذف صدا", "Delete audio"))}&lt;/div&gt;`).join("")} |
| 85 | ${button("meeting-pipeline-request", t("بررسی امکان پردازش", "Check processing availability"))} |
| 86 | ${button("meeting-pipeline-cancel", t("لغو بازبینی", "Cancel review"))}&lt;/div&gt;` |
| 87 | : !item.withdrawn &amp;&amp; item.consent &amp;&amp; candidates.length ? `&lt;form id="meeting-pipeline-review" class="stack"&gt; |
| 88 | &lt;label&gt;${t("مرحله", "Stage")} &lt;select name="stage"&gt;${pipeline.stages.map(({ id }) =&gt; |
| 90 | &lt;label&gt;${t("منبع متناسب با مرحله", "Source matching the stage")} &lt;select name="sources" multiple required&gt;${candidates.map(({ id, title }) =&gt; |
| 92 | ${user()?.bootstrap ? `&lt;label&gt;${t("درخواست زمینهٔ سازمانی اختیاری", "Optional organizational context query")} &lt;input name="contextQuery" maxlength="200"&gt;&lt;/label&gt;` : ""} |
| 137 | ${button("meeting-list", t("فهرست جلسات", "Meeting list"))} |
| 139 | &lt;form id="meeting-search" class="controls"&gt;&lt;label&gt;${t("جست‌وجوی جلسه", "Search meetings")} &lt;input name="query" maxlength="120"&gt;&lt;/label&gt;&lt;button type="submit" class="outline"&gt;${t("جست‌وجو", "Search")}&lt;/button&gt;&lt;/form&gt; |
| 141 | ${button("meeting-open-" + row.id, t("باز کردن", "Open"))}&lt;/div&gt;`).join("")} |
| 142 | ${projects.length ? `&lt;form id="meeting-create" class="stack"&gt; |
| 143 | &lt;label&gt;${t("عنوان جلسه", "Meeting title")} &lt;input name="title" required maxlength="120"&gt;&lt;/label&gt; |
| 144 | &lt;label&gt;${t("پروژه", "Project")} &lt;select name="project"&gt;${projects.map((p) =&gt; `&lt;option value="${safe(p.id)}"&gt;${safe(p.name)}&lt;/option&gt;`).join("")}&lt;/select&gt;&lt;/label&gt; |
| 145 | &lt;label&gt;${t("حالت جلسه", "Meeting mode")} &lt;select name="mode"&gt;${options(modeLabels)}&lt;/select&gt;&lt;/label&gt; |
| 146 | &lt;label&gt;${t("تعداد شرکت‌کنندگان", "Participants")} &lt;input type="number" name="participants" min="1" max="30" value="1" required&gt;&lt;/label&gt; |
| 147 | &lt;label&gt;${t("روز نگهداری", "Retention days")} &lt;select name="retention"&gt;&lt;option&gt;7&lt;/option&gt;&lt;option selected&gt;30&lt;/option&gt;&lt;option&gt;90&lt;/option&gt;&lt;/select&gt;&lt;/label&gt; |
| 150 | ${button("tab-projects",t("ساخت پروژه","Create a project"),"primary")}&lt;/div&gt;`}` : ` |
| 157 | ${item.state === "ready" ? `&lt;form id="meeting-start" class="stack"&gt; |
| 158 | &lt;label&gt;&lt;input type="checkbox" name="consent" required&gt; ${t("همهٔ شرکت‌کنندگان با ثبت و نگهداری متن دستی موافقت کرده‌اند.", "All participants agreed to manual notes and retention.")}&lt;/label&gt; |
| 161 | ${item.state === "open" ? button("meeting-pause", t("مکث", "Pause")) : button("meeting-resume", t("ادامه", "Resume"))} |
| 162 | ${button("meeting-stop", t("پایان جلسه", "Close meeting"))} |
| 163 | ${button("meeting-withdraw", t("پس گرفتن رضایت", "Withdraw consent"))}&lt;/div&gt;` : ""} |
| 164 | ${item.state === "open" ? `&lt;form id="meeting-entry" class="stack"&gt; |
| 165 | &lt;label&gt;${t("نوع یادداشت", "Entry type")} &lt;select name="kind"&gt;${options(kindLabels)}&lt;/select&gt;&lt;/label&gt; |
| 166 | &lt;label&gt;${t("متن", "Text")} &lt;input name="text" maxlength="1000" required&gt;&lt;/label&gt; |
| 168 | &lt;label&gt;${t("ثانیه از آغاز", "Seconds from start")} &lt;input name="elapsed" type="number" min="0" max="28800" value="0"&gt;&lt;/label&gt; |
| 169 | &lt;label&gt;${t("شماره گوینده", "Speaker number")} &lt;input name="speaker" type="number" min="1" value="1" max="${item.participants}"&gt;&lt;/label&gt; |
| 170 | &lt;label&gt;&lt;input name="uncertain" type="checkbox" checked&gt; ${t("گوینده نامطمئن", "Speaker uncertain")}&lt;/label&gt;&lt;/fieldset&gt; |
| 172 | &lt;label&gt;${t("مسئول", "Assignee")} &lt;input name="assigned" maxlength="80"&gt;&lt;/label&gt; |
| 173 | &lt;label&gt;${t("مهلت", "Due date")} &lt;input type="date" name="due"&gt;&lt;/label&gt;&lt;/fieldset&gt; |
| 175 | &lt;select name="sources" multiple&gt;${data.entries.filter(({ kind }) =&gt; kind === "transcript").map(({ id, seq, text }) =&gt; |
| 182 | ${item.consent &amp;&amp; !item.withdrawn &amp;&amp; entry.kind === "transcript" ? `&lt;details&gt;&lt;summary&gt;${t("اصلاح رونوشت", "Correct transcript")}&lt;/summary&gt; |
| 183 | &lt;form id="meeting-correct-${entry.id}" class="stack"&gt; |
| 184 | &lt;input type="hidden" name="revision" value="${entry.revision}"&gt; |
| 185 | &lt;label&gt;${t("متن", "Text")} &lt;input name="text" dir="auto" maxlength="1000" required value="${safe(entry.text)}"&gt;&lt;/label&gt; |
| 186 | &lt;label&gt;${t("گوینده", "Speaker")} &lt;input type="number" name="speaker" min="1" max="${item.participants}" value="${entry.speaker}" required&gt;&lt;/label&gt; |
| 187 | &lt;label&gt;&lt;input type="checkbox" name="uncertain" ${entry.uncertain ? "checked" : ""}&gt; ${t("گوینده نامطمئن", "Speaker uncertain")}&lt;/label&gt; |
| 191 | ${item.withdrawn ? "" : `&lt;form id="meeting-source-review-${entry.id}"&gt;&lt;input type="hidden" name="revision" value="${entry.revision}"&gt; |
| 194 | ? button("meeting-knowledge-" + (entry.linked ? "unlink-" : "link-") + entry.id, entry.linked |
| 196 | ${item.state === "closed" &amp;&amp; !item.withdrawn &amp;&amp; !entry.stale &amp;&amp; entry.task ? `&lt;form id="meeting-reminder-${entry.id}"&gt;&lt;label&gt;${t("زمان یادآوری وظیفه", "Task reminder time")} |
| 197 | &lt;input type="datetime-local" name="due" required&gt;&lt;/label&gt;&lt;button type="submit" class="outline"&gt;${t("تأیید یادآوری", "Approve reminder")}&lt;/button&gt;&lt;/form&gt;` : ""} |
| 198 | ${item.state === "closed" &amp;&amp; !item.withdrawn &amp;&amp; !entry.stale &amp;&amp; entry.kind === "action" &amp;&amp; !entry.promoted ? button("meeting-task-" + entry.id, t("تأیید ساخت وظیفه", "Approve task creation")) : ""}&lt;/div&gt;`).join("")} |
| 201 | ${button("meeting-delete", t("حذف جلسه", "Delete meeting"))}`} |

## web/personal-skills.js

| Line | Declaration |
| ---: | --- |
| 40 | ${button("personal-approve", skill.expired ? t("بازاعتبارسنجی و تأیید", "Revalidate and approve") : t("تأیید این نسخه", "Approve this version"), |
| 42 | ${button("personal-revoke", t("لغو تأیید", "Revoke approval"), "outline", busy &#124;&#124; skill.approved === null)} |
| 43 | ${button("personal-execute", t("اجرای محلی", "Run locally"), "outline", busy &#124;&#124; !skill.preview &#124;&#124; skill.expired &#124;&#124; skill.approved !== head.version)} |
| 44 | ${button("personal-timeline", t("نمایش تاریخچهٔ اجرا", "Show run history"), "outline", busy)} |
| 46 | &lt;details&gt;&lt;summary&gt;${t("اصلاح دستور نسخه", "Revise version guidance")}&lt;/summary&gt; |
| 47 | &lt;form id="personal-guidance" class="stack"&gt; |
| 49 | &lt;textarea name="guidance" rows="2" maxlength="500" dir="auto"&gt;${safe(head.guidance ?? "")}&lt;/textarea&gt;&lt;/label&gt; |
| 57 | ${head.runs &#124;&#124; result ? `&lt;form id="personal-feedback" class="stack"&gt; |
| 59 | &lt;textarea name="feedback" dir="auto" maxlength="500" rows="2"&gt;${safe(head.feedback)}&lt;/textarea&gt;&lt;/label&gt; |
| 60 | &lt;label&gt;${t("ارزیابی کلی نسخه", "Overall version assessment")} &lt;select name="outcome"&gt; |
| 65 | &lt;details&gt;&lt;summary&gt;${t("تاریخچهٔ نسخه‌ها", "Version history")}&lt;/summary&gt; |
| 69 | ${button("personal-forget-feedback-" + row.version, t("حذف بازخورد این نسخه", "Remove version feedback"), "outline", busy)}&lt;/p&gt;` : ""} |
| 70 | ${row.version &lt; head.version ? button("personal-compare-" + row.version, t("مقایسه با نسخهٔ فعلی", "Compare with current"), "outline", busy) : ""} |
| 71 | ${row.version &lt; head.version ? button("personal-rollback-" + row.version, t("بازگردانی به پیش‌نویس", "Restore as draft"), "outline", busy) : ""} |
| 90 | &lt;div class="controls"&gt;${button("personal-refresh", t("تازه‌سازی کتابخانه", "Refresh library"), "outline", busy)} |
| 91 | ${(library?.skills ?? []).map((item) =&gt; button("personal-open-" + item.id, safe(item.title) + " · " + state(item), "outline", busy)).join("")}&lt;/div&gt; |
| 95 | &lt;form id="personal-find" class="controls"&gt; |
| 97 | &lt;input name="query" type="search" dir="auto" maxlength="120" value="${safe(query)}"&gt;&lt;/label&gt; |
| 100 | ${evidence ? `&lt;form id="personal-author" class="stack"&gt; |
| 103 | &lt;input type="checkbox" name="evidence" value="${index}"&gt; &lt;bdi&gt;${safe(kind(row.kind))} · ${safe(row.preview)}&lt;/bdi&gt;&lt;/label&gt;&lt;/p&gt;`).join("") |
| 105 | &lt;label&gt;${t("الگوی اجرا", "Recipe")} &lt;select name="recipe"&gt;${(library?.recipes ?? []).map((row) =&gt; |
| 107 | &lt;label&gt;${t("نام مهارت", "Skill name")} &lt;input name="title" dir="auto" maxlength="96" value="${safe(head?.title ?? "")}"&gt;&lt;/label&gt; |
| 108 | &lt;label&gt;${t("ورود الگو (JSON)", "Import recipe (JSON)")} &lt;textarea name="import" dir="ltr" maxlength="2048" rows="2"&gt;&lt;/textarea&gt;&lt;/label&gt; |

## web/research.js

| Line | Declaration |
| ---: | --- |
| 45 | ${projects.length ? `&lt;label&gt;${t("پروژهٔ پژوهش", "Research project")} &lt;select id="research-project" ${busy ? "disabled" : ""}&gt; |
| 51 | ? `&lt;label class="field"&gt;&lt;input id="research-query" dir="auto" maxlength="300" |
| 53 | &lt;div class="controls"&gt;${button("research-search", t("جست‌وجوی وب", "Search the web"), "outline", busy)} |
| 54 | ${busy ? button("research-stop", t("توقف", "Stop")) : ""} |
| 55 | ${retry ? button("research-retry", t("تلاش دوباره", "Retry"), "outline", busy) : ""}&lt;/div&gt;` |
| 71 | ${read ? "" : button("research-read-" + source.id, t("خواندن صفحه", "Read page"), "outline", busy &#124;&#124; !fresh)} |
| 78 | &lt;div class="controls"&gt;${button("research-history-load", t("بارگیری تاریخچه", "Load history"), "outline", busy)} |
| 79 | ${history?.length ? button("research-history-clear", t("پاک کردن تاریخچه", "Clear history"), "outline", busy) : ""}&lt;/div&gt; |
| 83 | ${button("research-history-delete-" + id, t("حذف این جست‌وجو", "Delete this search"), "outline", busy)}&lt;ul&gt;${citations.map(({ url, title }) =&gt; |
| 206 | root.querySelector('[data-action="research-retry"]')?.remove(); |

## web/skill-lifecycle.js

| Line | Declaration |
| ---: | --- |
| 13 | ${button("personal-retention", t("تنظیم نگه‌داری تاریخچه", "Run-history retention"))} |
| 14 | ${retention ? `&lt;form id="personal-retention" class="stack"&gt; |
| 16 | &lt;select name="days"&gt;${retention.options.map((days) =&gt; `&lt;option value="${days ?? ""}" ${retention.days === days ? "selected" : ""}&gt; |
| 25 | return `&lt;details class="stack" ${review &#124;&#124; improvement != null ? "open" : ""}&gt; |
| 27 | &lt;form id="personal-evidence-review" class="stack"&gt; |
| 29 | &lt;select name="project"&gt;${[[null, t("فضای شخصی", "Personal space")], ...projects()].map(([id, label]) =&gt; |
| 32 | &lt;input name="query" dir="auto" maxlength="120" value="${safe(query)}"&gt;&lt;/label&gt; |
| 38 | ${review.candidates.length ? `&lt;form id="personal-rebuild" class="stack"&gt; |
| 40 | ${review.candidates.map((item, index) =&gt; `&lt;p&gt;&lt;label&gt;&lt;input type="checkbox" name="evidence" value="${index}"&gt; |
| 45 | ${button("personal-improvement", t("پیشنهاد بر اساس نتیجهٔ اجرا", "Suggest from run outcomes"))} |
| 50 | ${button("personal-improvement-draft", t("ذخیرهٔ پیشنهاد به‌عنوان پیش‌نویس", "Save suggestion as a draft"))}` : ""} |

## web/skill-timeline.js

| Line | Declaration |
| ---: | --- |
| 15 | ${button("personal-run-open-" + item.id, t("بازخورد این اجرا", "Feedback for this run"))} |
| 17 | ${timeline.next ? button("personal-timeline-next", t("اجراهای قدیمی‌تر", "Older runs")) : ""} |
| 18 | ${button("personal-timeline-close", t("بستن تاریخچه", "Close history"))}&lt;/section&gt;` : ""} |
| 19 | ${activeRun ? `&lt;form id="personal-run-feedback" class="stack"&gt; |
| 22 | &lt;label&gt;${t("نتیجهٔ گزارش‌شده", "Reported outcome")} &lt;select name="outcome"&gt; |
| 27 | &lt;label&gt;${t("بازخورد خصوصی", "Private feedback")} &lt;textarea name="feedback" maxlength="500" rows="2" dir="auto"&gt;${safe(activeRun.feedback)}&lt;/textarea&gt;&lt;/label&gt; |

## web/vision.js

| Line | Declaration |
| ---: | --- |
| 177 | const capture = root.querySelector('[data-action="vision-frame"]'); |
| 218 | &lt;label&gt;${t("دوربین", "Camera")} &lt;select id="vision-facing" ${blocked &#124;&#124; !hasCamera ? "disabled" : ""}&gt; |
| 222 | ${cameras.length &gt; 1 ? `&lt;label&gt;${t("وب‌کم", "Webcam")} &lt;select id="vision-device"${blocked ? " disabled" : ""}&gt; |
| 226 | ${button("vision-camera", t("بازکردن دوربین", "Open camera"), "outline", blocked &#124;&#124; !hasCamera)} |
| 227 | ${button("vision-screen", t("اشتراک صفحه", "Share screen"), "outline", blocked &#124;&#124; !hasScreen)} |
| 228 | ${button("vision-upload", t("انتخاب تصویر یا نماگرفت", "Choose image or screenshot"), "outline", blocked)} |
| 229 | &lt;input id="vision-file" type="file" accept="image/png,image/jpeg,image/webp" hidden&gt; |
| 230 | ${streaming ? button("vision-frame", frame ? t("گرفتن دوباره", "Retake frame") : t("گرفتن تصویر", "Capture frame"), "outline", true) : ""} |
| 231 | ${source === "camera" &amp;&amp; !blocked ? button("vision-camera-off", t("بستن دوربین", "Close camera")) : ""} |
| 232 | ${streaming &#124;&#124; opening &#124;&#124; running &#124;&#124; loadingFrame ? button("vision-stop", t("توقف", "Stop")) : ""} |
| 237 | ? `&lt;div class="controls"&gt;${button("vision-rotate", t("چرخاندن", "Rotate"), "outline", blocked)} |
| 238 | ${button("vision-clear", t("پاک‌کردن تصویر و زمینه", "Clear image and context"))}&lt;/div&gt;` |
| 241 | &lt;label class="field"&gt;&lt;textarea id="vision-question" rows="3" maxlength="4000" dir="auto" aria-label="${t("پرسش دربارهٔ تصویر", "Question about the image")}"&gt;${safe(question)}&lt;/textarea&gt;&lt;/label&gt; |
| 243 | ${thread ? `&lt;label&gt;&lt;input type="checkbox" id="vision-thread" ${linkedThread === thread.id ? "checked" : ""} ${blocked ? "disabled" : ""}&gt; |
| 247 | ${button("vision-ask", t("ارسال قاب برای تحلیل", "Send the frame for analysis"), "outline", !frame &#124;&#124; !allowed &#124;&#124; blocked)} |
| 248 | ${button("vision-speak", t("پرسش فارسی و ارسال قاب", "Ask in Persian and send frame"), "outline", !frame &#124;&#124; !allowed &#124;&#124; blocked &#124;&#124; !hasMic)} |
| 249 | ${button("vision-continuous", t("گفت‌وگوی پیوسته با همین قاب", "Continuous voice with this frame"), "outline", !frame &#124;&#124; !allowed &#124;&#124; blocked &#124;&#124; !hasMic)} |

## Server path families

| Path | Declaration lines |
| --- | --- |
| /api/actions | 195, 541, 738 |
| /api/activate | 194, 717, 1565, 1575, 1576, 1582 |
| /api/admin | 692, 743 |
| /api/admin/recovery | 721 |
| /api/admin/reports | 674 |
| /api/business | 196, 446, 749 |
| /api/chat | 199, 724 |
| /api/conversation | 194, 471 |
| /api/conversation/routing | 199, 441 |
| /api/conversations | 194, 466, 725 |
| /api/creator/bootstrap | 481, 747 |
| /api/device-actions | 741 |
| /api/devices | 196, 430, 521, 740 |
| /api/documents | 195, 601, 732 |
| /api/entitlement | 196, 440 |
| /api/guardian | 670, 744 |
| /api/guide | 423 |
| /api/integrations | 195, 540, 748 |
| /api/login | 194, 311, 717, 844, 848, 1565, 1572 |
| /api/logout | 194, 777, 780, 788 |
| /api/meeting-audio | 196, 553, 736 |
| /api/meeting-pipeline | 196, 547, 737 |
| /api/meetings | 196, 568, 735 |
| /api/memory | 195, 645, 730 |
| /api/memory/context | 195, 731 |
| /api/models | 660, 729 |
| /api/personal-skills | 196, 493, 746 |
| /api/recover | 194, 717, 1571, 1576, 1578, 1590 |
| /api/research | 727 |
| /api/research/history | 664, 728 |
| /api/session | 194, 445 |
| /api/skills | 510 |
| /api/skills/review | 505, 745 |
| /api/studio | 588, 734 |
| /api/subscription | 195, 436, 742 |
| /api/vision | 726 |
| /api/voice/admission | 434 |
| /api/workflows | 195, 539, 739 |
| /api/workspace/search | 195, 733 |
