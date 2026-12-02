import { canOpenRoute, knownRoute, navigationGroups, routeAction, routeFor, routes, workspaceTab } from "../routes.mjs";
import { createBusinessUI } from "./business.js";
import { businessIntent } from "../business-shared.mjs";
import { capabilities, modules } from "../capabilities.mjs";
import { createGuideUI } from "./guide.js";
import { readEvents } from "../stream-events.mjs";
import lensMap from "./art/glass-normal.png";
import { draftDocument, notesCsv } from "./artifacts.js";
import { energyCore, voiceStates } from "./core.js";
import { icon } from "./icons.js";
import { Signal } from "./identity/audio.js";
import { DuplexAudio, duplexAudioAvailable } from "./identity/duplex-audio.js";
import { mountAssistantHead } from "./identity/assistant-head.js";
import { crystalIcon, crystalWaves, robotArtwork, environmentArtwork, signature } from "./assistant-hud.js";
import { authorizeMicrophone, awaitPersianVoice, localPersianVoice, microphoneAvailable, deviceReadiness, persianRecognitionAvailable, recognizePersian, speakPersian, voiceCapabilities } from "./identity/persian-speech.js";
import { mountScope } from "./instruments.js";
import { createBootstrapUI } from "./bootstrap.js";
import { createDevicesUI } from "./devices.js";
import { adaptiveIntent } from "../adaptive-analysis.mjs";
import { createPersonalSkillsUI } from "./personal-skills.js";
import { createMeetingUI } from "./meetings.js";
import { createResearchUI } from "./research.js";
import { createVisionUI } from "./vision.js";
const app = document.querySelector("#app");
const standalone =
  location.protocol === "file:" || document.documentElement.hasAttribute("data-standalone");
const entryPage = standalone || ["/login", "/review"].includes(location.pathname) ? "login" : "guest";
const entryParams = new URLSearchParams(location.search);
function resumeDestination() {
  const requested = new URL(location.href).searchParams.get("view");
  return knownRoute(requested) ? requested : null;
}
const resumeView = resumeDestination();
const resumeCapability = resumeView === "guide" && Object.hasOwn(capabilities, entryParams.get("capability") ?? "") ? entryParams.get("capability") : null;
const gateResult = entryParams.get("result");
const guideEntry = !standalone && location.pathname === "/guide";
let guestModule = guideEntry ? "guide" : "chat",
  authIntent = entryPage === "guest" && gateResult ? "signin" : null,
  authCapability = entryPage === "guest" && gateResult ? resumeCapability : null,
  authInFlight = false;
let lang = entryParams.get("lang") === "en" ? "en" : "fa",
  page = entryPage,
  review = false,
  session = null,
  activation = entryParams.get("flow") === "activate",
  recovery = entryParams.get("flow") === "recover",
  drawer = false,
  feedback = "",
  reveal = false;
let tab = "history",
  guideDraft = "",
  period = "month",
  draft = "",
  files = [],
  demoState = "idle",
  users = null,
  registration = null,
  issuedInvite = "",
  adminHealth = null,
  commandCenter = null,
  reportSnapshot = null,
  codexDraft = "",
  accountQuery = "",
  accountAfter = "",
  revocations = [],
  guardianState = null,
  skillInventory = null,
  skillReviews = null,
  modelRegistry = null,
  providerDiagnostic = null,
  studioState = null,
  studioProviderKey = "",
  studioAssetsOnly = false,
  studioFocus = null,
  studioPending = null,
  studioRequest = null,
  studioPoll = null,
  connectorState = null,
  connectorBusy = false,
  micState = "";
const t = (fa, en) => (lang === "fa" ? fa : en);
const safe = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const canPreview = standalone || ["localhost", "127.0.0.1"].includes(location.hostname);
let modelChoices = null, routingChoice = null, paidSubmission = null;
const manualPaidRoute = (choice = routingChoice) => choice?.strategy === "manual" &&
  modelChoices?.find((route) => route.id === choice.routeId && route.cost === "paid");
function confirmPaidSubmission(route, message) {
  const confirmation = route.localAllocationRial
    ? t("این ارسال از سهم محلی کسر می‌شود. مبلغ برداشت نبغه ممکن است متفاوت باشد. ارسال شود؟",
      "This dispatch uses the local allocation. Nabeghe may debit a different amount. Send it?")
    : t("این پیام از بودجهٔ مدل پولی نبغه استفاده می‌کند. ارسال شود؟",
      "This message uses the paid Nabeghe budget. Send it?");
  if (!confirm(confirmation)) return false;
  if (paidSubmission?.route !== route.id || paidSubmission.message !== message)
    paidSubmission = { route: route.id, message, id: crypto.randomUUID() };
  return true;
}
let textRun = null, partialReply = "", textLatency = null;
let voiceTiming = null, voiceStopAt = null;
const threadDrafts = new Map();
let conversationThreads = null, currentThread = null, conversationQuery = "",
  catalogBusy = false, threadFeedback = "", retryMessage = null;
let turns = [],
  historyBefore = null,
  historyLoading = false,
  historyLoaded = false,
  historyError = "",
  sending = false,
  chatFeedback = "";
let workspaceEpoch = 0,
  meterTimer = 0;
let head = null,
  stopScope = null,
  lastPortrait = null,
  voiceEpoch = 0,
  voiceRun = null;
let voiceReadiness = null, voiceKeyboard = false, deviceVoice = false, duplexAudio = null;
let voiceTranscript = "", voiceReply = "", voiceRetry = false, voiceDraftReady = false, audioOpening = false;
let projects = [],
  projectsLoaded = false,
  projectIds = new Map(),
  taskView = null,
  dueReminders = [],
  activeProject = "",
  notes = [],
  memoryNotes = [],
  loadedMemoryScope,
  memoryContextDays = null,
  selectedMemory = null,
  rankedMemory = null,
  includeEarlierQuestions = false,
  includeBootstrap = false,
  actionPlan = null,
  workflowState = null,
  workflowTask = null,
  editingNote = null,
  privateDocuments = null,
  loadedDocumentScope,
  workspaceSearch = null,
  documentFormats = { read: [], write: [] },
  documentAnalysis = null,
  documentOcr = null,
  documentQuestion = "",
  documentSecond = "",
  documentPreview = null,
  savedDrafts = [],
  resources = [],
  query = "";
let businessDraft = "", businessReply = "", businessFeedback = "";
const activeChat = () => page === "main" || page === "business";
const activeVoice = () => page === "voice" || activeChat();
const signal = new Signal(() => {
  demoState = "idle";
  micState = t("پخش یا دریافت صدا پایان یافت.", "Audio session ended.");
  if (activeVoice()) syncVoice();
});
const readVoiceSignal = () => duplexAudio?.level() ?? signal.read();
function stopAudio() {
  voiceEpoch++;
  voiceReadiness = null;
  voiceKeyboard = false;
  clearInterval(meterTimer);
  signal.stop();
  if (voiceRun) {
    voiceStopAt = performance.now();
    voiceRun.abort();
    voiceRun = null;
    sending = false;
  }
  duplexAudio?.close();
  duplexAudio = null;
}
function clearWorkspace() {
  businessUI.clear();
  businessDraft = businessReply = businessFeedback = "";
  personalSkillsUI.clear();
  registration = adminHealth = commandCenter = reportSnapshot = null;
  accountQuery = accountAfter = "";
  issuedInvite = "";
  guideUI.clear();
  guideDraft = codexDraft = "";
  voiceTiming = null;
  voiceStopAt = null;
  voiceTranscript = voiceReply = "";
  voiceRetry = voiceDraftReady = deviceVoice = false;
  meetingUI.clear();
  studioState = studioPending = studioRequest = null;
  studioProviderKey = "";
  studioAssetsOnly = false;
  studioFocus = null;
  clearTimeout(studioPoll);
  modelChoices = null;
  routingChoice = paidSubmission = null;
  textRun?.abort();
  textRun = null;
  partialReply = "";
  textLatency = null;
  tab = "history";
  workspaceEpoch++;
  projects = [];
  projectsLoaded = false;
  projectIds.clear();
  taskView = null;
  dueReminders = [];
  connectorState = null;
  deviceUI.clear();
  connectorBusy = false;
  activeProject = "";
  notes = [];
  memoryNotes = [];
  loadedMemoryScope = undefined;
  memoryContextDays = null;
  selectedMemory = null;
  rankedMemory = null;
  includeEarlierQuestions = false;
  includeBootstrap = false;
  bootstrapUI.clear();
  actionPlan = null;
  workflowState = null;
  workflowTask = null;
  editingNote = null;
  privateDocuments = null;
  loadedDocumentScope = undefined;
  workspaceSearch = null;
  documentFormats = { read: [], write: [] };
  documentAnalysis = null;
  documentOcr = null;
  documentQuestion = "";
  documentSecond = "";
  documentPreview = null;
  savedDrafts = [];
  resources = [];
  threadDrafts.clear();
  conversationThreads = currentThread = null;
  conversationQuery = threadFeedback = "";
  catalogBusy = false;
  retryMessage = null;
  turns = [];
  historyBefore = null;
  historyLoading = historyLoaded = false;
  historyError = "";
  sending = false;
  chatFeedback = "";
  query = "";
}
const names = () => ({
  login: t("ورود", "Sign in"),
  main: t("دستیار من", "My assistant"),
  business: t("مدیریت کسب‌وکار", "Business Intelligence"),
  voice: t("دستیار صوتی", "Voice assistant"),
  vision: t("بینایی جارویس", "JARVIS Vision"),
  research: t("پژوهش جارویس", "JARVIS Research"),
  workspace: t("فضای کار", "Workspace"),
  monitor: t("پایش و ابزارها", "Monitor & tools"),
  studio: t("استودیو", "Studio"),
  meetings: t("جلسات", "Meetings"),
  plans: t("اشتراک", "Subscription"),
  guide: t(capabilities.guide.fa[0], capabilities.guide.en[0]),
  admin: t("مدیریت سازنده", "Creator administration"),
  history: t("گفت‌وگوها", "Conversations"),
  projects: t("پروژه‌ها", "Projects"),
  memory: t("حافظه", "Memory"),
  files: t("فایل‌ها", "Files"),
  gallery: t("گالری", "Gallery"),
  skills: t("مهارت‌ها", "Skills"),
});
const glyph = {
  main: "core",
  voice: "wave",
  vision: "image",
  research: "search",
  workspace: "folder",
  monitor: "wave",
  studio: "layers",
  meetings: "chat",
  plans: "plan",
  guide: "file",
  admin: "shield",
  history: "chat",
  projects: "layers",
  memory: "memory",
  files: "file",
  gallery: "image",
  skills: "layers",
};
const label = (k) => names()[k];
const productName = () => t("جارویس شادوِرس", "SHADVERSE JARVIS");
const emblem = () => '<div class="emblem"><img src="./icon-192.png" alt=""></div>';
const assistantPortrait = (state, passive = false) => energyCore(state, passive).replace("<canvas",
  `<img class="xvi-head-fallback" src="${robotArtwork}" alt="" aria-hidden="true"><canvas`);
const identityStage = () => `<div class="identity-stage" aria-hidden="true">${assistantPortrait("idle", true)}</div>`;
const drawerInert = (maxWidth) => drawer && matchMedia(`(max-width: ${maxWidth}px)`).matches ? " inert" : "";
const room = () => `<div class="dna-room" aria-hidden="true"><img src="${environmentArtwork}" alt="" decoding="async"></div>`;
const dnaWordmark = () => `<span class="dna-brand">${signature()}<span class="dna-brand-title" dir="ltr">SHADVERSE <bdi lang="fa">شادوِرس</bdi></span></span>`;
const pageGlyph = {
  main: "home", business: "workspace", voice: "audio", vision: "image", research: "research", studio: "studio", workspace: "workspace",
  projects: "projects", history: "chat", memory: "memory", skills: "skills", files: "documents", gallery: "image",
  monitor: "settings", meetings: "video", plans: "plans", guide: "documents", admin: "admin",
};
const brand = () =>
  `<div class="brand">${signature()}<strong>${productName()}</strong></div>`;
const language = () =>
  `<button class="outline lang" data-action="lang">${icon("globe")}${t("EN", "فارسی")}</button>`;
const button = (action, body, cls = "outline", disabled = false) =>
  `<button type="button" class="${cls}" data-action="${action}"${disabled ? " disabled" : ""}>${body}</button>`;
const businessUI = createBusinessUI({
  api, t, safe, button, render, title, command: businessCommand, user: () => session,
  active: () => page === "business" && !review, onAuth: returnToGate,
});
function openBusinessRequest(message) {
  if (!session || review || !businessUI.intent(message)) return false;
  stopAudio();
  if (page !== "business") {
    voiceTranscript = voiceReply = "";
    voiceRetry = voiceDraftReady = false;
    drawer = false;
    page = "business";
    routeHistory();
  }
  demoState = "idle";
  micState = "";
  businessDraft = businessReply = "";
  businessFeedback = t("دورهٔ گزارش تغییر کرد.", "Report period selected.");
  void businessUI.load();
  return true;
}
const bootstrapUI = createBootstrapUI({
  root: app, api, render, t, safe, button, onAuth: returnToGate,
  active: () => page === "admin", user: () => review ? null : session, show: (message) => { feedback = message; },
});
const deviceUI = createDevicesUI({
  root: app, api, render, t, safe, button, onAuth: returnToGate,
  active: () => page, user: () => review ? null : session, show: (message) => { feedback = message; },
});
const research = createResearchUI({
  root: app, api, render, t, safe, button, onAuth: returnToGate,
  active: () => page === "research" && !review && session?.role === "creator",
  available: () => session?.research,
  historyAllowed: () => session?.researchHistory,
});
const vision = createVisionUI({
  root: app, api, render, t, safe, button, onAuth: returnToGate,
  active: () => page === "vision" && !review && session?.role === "creator",
  limits: () => session?.vision,
  selectedConversation: () => currentThread,
  onCompletedTurn: (turn) => { if (turn) mergeTurns([turn]); },
});
const notice = () => `<p class="notice" role="status">${safe(feedback)}</p>`;
const previewLabel = () => t("پیش‌نمایش", "Preview");
const offline = () => ({
  paused: t("نگهبان استنتاج را متوقف کرده است.", "Guardian paused inference."),
  closed: t("مسیر مصوب مدل برای گفت‌وگو در دسترس نیست.", "No approved model route is available for chat."),
})[session?.chatConnection] ?? t("گفت‌وگو برای این نشست در دسترس نیست.", "Chat is unavailable for this session.");
const attribution = () =>
  `<a href="./OpenClaw-LICENSE.txt" target="_blank" rel="noopener">OpenClaw · MIT</a>`;
function gatePanel(contextual = false) {
  const heading = recovery ? t("بازیابی حساب", "Recover account") : activation
    ? t("فعال‌سازی حساب", "Activate account")
    : t("ورود به جارویس", "Sign in to JARVIS");
  const field = (id, text, type, ico, ac, placeholder) =>
    `<label>${text}<span class="field">${icon(ico)}<input name="${id}" type="${type}" autocomplete="${ac}" required dir="${id === "code" ? "ltr" : id === "name" ? "auto" : lang === "fa" ? "rtl" : "ltr"}" placeholder="${placeholder}" ${id === "name" ? 'minlength="3" maxlength="48" pattern="[A-Za-z0-9_.\\-]+" autocapitalize="none" spellcheck="false"' : id === "code" ? 'minlength="43" maxlength="43" autocapitalize="none" spellcheck="false"' : 'minlength="12" maxlength="256"'}>${id === "password" ? button("reveal", icon("eye"), "eye") : ""}</span></label>`;
  const section = contextual ? "dialog" : "section";
  const context = contextual && (authCapability || authIntent !== "signin")
    ? `<p class="sub">${t("برای ادامه وارد شوید", "Sign in to continue")} · ${safe(authCapability ? guideUI.copy(authCapability)[0] : guestModules()[authIntent].name)}</p>`
    : "";
  return `<${section} class="gateform product-gate glass${contextual ? "" : " dna-gate"}" dir="${lang === "fa" ? "rtl" : "ltr"}"${contextual ? ' id="guest-auth" aria-labelledby="gate-title"' : ""}><div class="gate-edge" aria-hidden="true"></div><div class="identity">${dnaWordmark()}</div><h1 id="gate-title">${heading}</h1>${context}<p class="sub">${recovery ? t("کد یک‌بارمصرف را از اپراتور پس از احراز هویت دریافت کنید.", "Obtain a single-use code from your operator after identity verification.") : activation ? t("حساب خود را با کد ثبت‌نام فعال کنید.", "Activate your account with a registration code.") : t("وارد فضای شخصی خود شوید.", "Sign in to your private workspace.")}</p>
 <form id="auth" method="post" action="/api/${recovery ? "recover" : activation ? "activate" : "login"}">
 <input type="hidden" name="entry" value="${entryPage}">
 <input type="hidden" name="destination" value="${authCapability ? "guide" : guestModules()[authIntent]?.destination ?? resumeDestination() ?? (guideEntry ? "guide" : "main")}">
 <input type="hidden" name="capability" value="${safe(authCapability ?? resumeCapability ?? "")}">
 <input type="hidden" name="language" value="${lang}">
 ${field("name", t("نام کاربری", "Username"), "text", "user", "username", "jarvis.user")}
 ${field("password", recovery ? t("رمز عبور جدید", "New password") : t("رمز عبور", "Password"), reveal ? "text" : "password", "lock", activation || recovery ? "new-password" : "current-password", "••••••••••••")}
 ${activation || recovery ? field("code", recovery ? t("کد بازیابی", "Recovery code") : t("کد ثبت‌نام", "Registration code"), "password", "key", "off", "•••• ••••")
  : `<label class="remember-device"><input type="checkbox" name="remember"> ${t("من را در این دستگاه خصوصی به خاطر بسپار (۷ روز)", "Remember me on this private device (7 days)")}</label>`}
 ${notice()}<button class="primary" type="submit">${recovery ? t("تغییر رمز عبور", "Reset password") : activation ? t("فعال‌سازی", "Activate") : t("ورود به جارویس شادوِرس", "Sign in to SHADVERSE JARVIS")}</button></form>
 <div class="gateactions">${activation || recovery ? button("auth-back", t("بازگشت به ورود", "Back to sign in"), "textbtn")
  : button("activation", t("فعال‌سازی با کد ثبت‌نام", "Activate with a registration code"), "textbtn") +
    button("recovery", t("بازیابی رمز عبور", "Recover password"), "textbtn")}</div>
 ${canPreview && !contextual ? button("review", t("مشاهدهٔ پیش‌نمایش", "Explore visual preview"), "reviewbtn") : ""}
 ${contextual ? button("guest-dismiss", t("بستن", "Close"), "textbtn") : ""}</${section}>`;
}
function gate() {
  return `<main class="gate dna-gate gate-entrance">${room()}<header class="bar gate-top">${language()}</header><div class="gatebody">
 ${gatePanel()}<div class="gate-gallery" aria-hidden="true">${identityStage()}<span dir="ltr">JARVIS</span></div></div><footer class="foot"><span class="en">SHADVERSE ©</span>${attribution()}</footer></main>`;
}
function guestModules() {
  return Object.fromEntries(modules.map((id) => {
    const { fa, en, destination } = capabilities[id === "vision" ? "visionPreview" : id];
    const [name, description] = t(fa, en);
    return [id, { name, description, destination }];
  }));
}
const guideActive = () => page === "guide" || (page === "guest" && guestModule === "guide");
const guideUI = createGuideUI({
  root: app, api, t, safe, button, render, active: () => guideActive() && !authIntent,
  signedIn: () => Boolean(session),
});
const orbitArtwork = () => `<div class="orbit-art" aria-hidden="true"><span></span><i></i><b></b></div>`;
const guestIcons = { chat: "chat", voice: "audio", vision: "image", projects: "projects", meetings: "video", studio: "studio", plans: "plans", guide: "documents" };
// ORBIT OS AppShell, Sidebar and Topbar, adapted to the actual capability actions.
function guest() {
  const modules = guestModules();
  const current = modules[guestModule];
  return `<div class="shell orbit-shell guest-shell dna-shell" data-page="guest">${room()}<aside id="product-navigation" class="rail glass ${drawer ? "open" : ""}">${button("menu", icon("close"), "iconbtn drawerclose")}${brand()}
      <nav class="navgroup" aria-label="${t("بخش‌های جارویس", "JARVIS sections")}">${Object.entries(modules).map(([key, module]) =>
        `<button type="button" class="navbtn${key === guestModule ? " selected" : ""}" data-action="guest-view-${key}"${key === guestModule ? ' aria-current="page"' : ""} aria-label="${safe(module.name)}">${crystalIcon(guestIcons[key])}<span class="orbit-label">${safe(module.name)}</span></button>`
      ).join("")}</nav>
    </aside><button class="scrim ${drawer ? "open" : ""}" aria-label="${t("بستن منو", "Close menu")}" data-action="menu"></button>
    <main class="main"${drawerInert(800)}><header class="top dna-topline"><div class="topstart">${button("menu", icon("menu"), "iconbtn mobilemenu")}</div>
      <div class="topname">${dnaWordmark()}<span class="dna-product-page">${page === "guest" ? "" : label(page)}</span></div><div class="topactions">${language()}${button("guest-signin", label("login"))}</div></header>
      <div class="page">${guestModule === "guide" ? guideUI.view() : `
      <section class="surface guest-hero dna-guest-hero"><div class="dna-projection" aria-hidden="true"><img src="${robotArtwork}" alt=""></div><div class="hero-copy"><span class="hero-mark">${crystalIcon(guestIcons[guestModule])}</span>
        <h1>${guestModule === "chat" ? t("جارویس شادوِرس", "SHADVERSE JARVIS") : current.name}</h1>
        <p class="sub">${current.description}</p>
        ${current.destination ? button("guest-continue", t("ورود برای ادامه", "Sign in to continue") + icon("arrow"), "primary") : ""}
      </div></section>
      <section class="guest-index" aria-labelledby="guest-capabilities"><h2 id="guest-capabilities">${t("قابلیت‌ها", "Capabilities")}</h2>
      <div class="guest-tiles">${["projects", "voice", "vision", "meetings", "studio", "guide"].map((id) =>
        button("guest-tile-" + id, crystalIcon(guestIcons[id]) + "<span><strong>" + safe(modules[id].name) +
          "</strong><small>" + safe(modules[id].description) + "</small></span>", "guest-tile glass")).join("")}</div>
      </section>`}${!authIntent ? notice() : ""}</div>
      <footer class="footnote"><span class="en">SHADVERSE ©</span>${attribution()}</footer>
    </main>${authIntent ? gatePanel(true) : ""}</div>`;
}
function dismissGuestAuth() {
  if (authInFlight) return;
  const trigger = authCapability ? "guide-try-" + authCapability : authIntent === "signin" ? "guest-signin" : "guest-continue";
  authIntent = authCapability = null;
  activation = recovery = false;
  reveal = false;
  feedback = "";
  render();
  app.querySelector(`[data-action="${trigger}"]`)?.focus();
}
const meetingUI = createMeetingUI({
  api, t, safe, button, title: (key) => title(key),
  user: () => session, active: () => page === "meetings", render,
  show: (message) => { feedback = message; }, onAuth: returnToGate,
});
const starters = () => ({
  summarize: [
    t("خلاصه‌سازی متن", "Summarize text"),
    t("این متن را برایم خلاصه کن.", "Please summarize this text."),
  ],
  plan: [
    t("برنامه‌ریزی روزانه", "Plan my day"),
    t("کمکم کن برای امروز برنامه‌ریزی کنم.", "Help me plan my day."),
  ],
});
const memoryKinds = () => ({
  note: t("یادداشت", "Note"),
  preference: t("ترجیح", "Preference"),
  knowledge: t("دانسته", "Knowledge"),
  conversation: t("پرسش قبلی", "Earlier question"),
  organization: t("دانش سازمانی سازنده", "Creator organizational knowledge"),
});
function memoryComposer() {
  const reviewed = rankedMemory?.message === draft.trim() &&
    rankedMemory.scope.projectId === chatScope() && rankedMemory.scope.threadId === currentThread?.id ? rankedMemory : null;
  const preview = reviewed?.context;
  return `<div class="controls">
    ${button("memory-rank", t("یافتن حافظهٔ مرتبط", "Find relevant memory"), "outline", sending)}
    <bdi>${t("دامنه", "Scope")} · ${safe(
      (currentThread ? (currentThread.projectId ? projectName(currentThread.projectId) : "") : activeProject) || t("شخصی", "Personal"),
    )}</bdi>
    <label><input id="memory-earlier" type="checkbox" ${includeEarlierQuestions ? "checked" : ""}>
      ${t("پرسش‌های قبلی هم جست‌وجو شوند", "Also search earlier questions")}</label>
    ${session?.bootstrap ? `<label><input id="memory-bootstrap" type="checkbox" ${includeBootstrap ? "checked" : ""}>
      ${t("جست‌وجو در بستهٔ سازنده", "Search Creator Bootstrap")}</label>` : ""}
    </div>${reviewed?.recommendations?.length ? `<section id="skill-suggestions"><h3>${t("مهارت‌های تأییدشدهٔ مرتبط", "Relevant approved skills")}</h3>
      <ul>${reviewed.recommendations.map(({ id, title, version }) => `<li>${button("context-skill-" + id,
        safe(title) + " · v" + version, "outline")}</li>`).join("")}</ul>
      <p class="sub">${t("این پیشنهادها محلی‌اند و همراه پیام ارسال نمی‌شوند.", "These local suggestions stay outside the model request.")}</p></section>` : ""}
    ${preview?.length ? `<div id="ranked-context">${button("memory-unrank", t("برداشتن زمینه", "Remove context"))}
      <ul>${preview.map(({ kind, text }) => `<li><bdi>${memoryKinds()[kind]} · ${safe(text)}</bdi></li>`).join("")}</ul>
      <p class="sub">${t("با ارسال پیام به مدل، موارد بالا هم فرستاده می‌شوند.", "When you send a model request, the context above is included.")}</p></div>` : ""}`;
}
function actionComposer() {
  if (!session || review) return "";
  const plan = actionPlan?.prompt === draft.trim() ? actionPlan : null;
  return `<div class="controls">${button("intent-preview", t("بازبینی اقدام", "Review action"))}
    ${plan ? `<div id="draft-action" class="controls">${plan.action === "browser.open"
      ? `<a class="outline" href="${safe(plan.url)}" target="_blank" rel="noopener noreferrer">${t("باز کردن", "Open")} · <bdi>${safe(plan.url)}</bdi></a>`
      : `<bdi>${safe(plan.label)}${plan.target ? " · " + safe(plan.target) : ""}${plan.due ? " · " + safe(
        new Date(plan.due).toLocaleString(lang === "fa" ? "fa-IR" : "en")) : ""}</bdi>${button("intent-confirm", t("تأیید و اجرا", "Confirm and run"))}`}
      ${button("intent-cancel", t("لغو اقدام", "Cancel action"))}</div>` : ""}</div>`;
}
const paidLimitFields = () => [
  ["dailyRials", t("سقف روزانهٔ کل", "Global daily limit")],
  ["monthlyRials", t("سقف ماهانهٔ کل", "Global monthly limit")],
  ["userDailyRials", t("سقف روزانهٔ حساب", "Account daily limit")],
  ["userMonthlyRials", t("سقف ماهانهٔ حساب", "Account monthly limit")],
];

function paidModelPanel(paid, evidence) {
  if (!paid) return "";
  const { pricing, global, user, budget, terms } = paid;
  const labels = {
    unverified: t("شرایط اجرا و قیمت هنوز تأیید نشده‌اند.", "Runtime and pricing review is pending."),
    disabled: t("در انتظار تأیید بودجهٔ سازنده", "Awaiting Creator budget approval"),
    held: t("متوقف تا تطبیق مصرف نامشخص یا خارج از سقف", "Held for unresolved usage or overrun"),
    approved: t("تأییدشده برای انتخاب دستی", "Approved for manual selection"),
  };
  const number = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en", { maximumFractionDigits: 7 });
  const money = (micros) => `${number.format(micros / 1e6)} ${t("ریال", "IRR")} · ${number.format(micros / 1e7)} ${t("تومان", "toman")}`;
  const meter = (label, row) => `<p>${label} · ${t("هزینه بر پایهٔ توکن ثبت‌شده", "Cost from metered tokens")} <bdi>${money(row.metered)}</bdi> ·
    ${t("رزرو باقی‌مانده", "Outstanding reservation")} <bdi>${money(row.reserved)}</bdi> ·
    ${t("توکن", "Tokens")} <bdi>${number.format(row.tokens)}</bdi> ·
    ${t("بدون اندازه‌گیری", "Unmetered")} <bdi>${number.format(row.unmetered)}</bdi></p>`;
  return `<section class="stack">
    <h3>${t("مصرف و بودجهٔ نبغه", "Nabeghe usage and budget")}</h3>
    <p>${labels[paid.state]} · <bdi>UTC</bdi></p>
    ${paid.state === "approved" && !paid.canReserve
      ? `<p role="status">${t("ماندهٔ بودجه برای رزرو درخواست بعدی کافی نیست.", "Remaining budget cannot cover the next reservation.")}</p>` : ""}
    <p class="sub">${evidence === "simulated" ? t("دادهٔ شبیه‌سازی‌شده", "Simulated data")
      : t("محاسبه با نرخ تأییدشده و شمارش توکن درگاه. صورتحساب ارائه‌دهنده جداگانه بررسی می‌شود.",
        "Calculated using the reviewed tariff and Gateway token counts. Verify provider invoices separately.")}</p>
    ${meter(t("کل امروز", "Global today"), global.daily)}
    ${meter(t("کل این ماه", "Global this month"), global.monthly)}
    ${user ? meter(t("حساب من امروز", "My account today"), user.daily) + meter(t("حساب من این ماه", "My account this month"), user.monthly) : ""}
    ${budget ? `<p class="sub">${paidLimitFields().map(([key,label]) => `${label} <bdi>${money(budget[key]*1e6)}</bdi>`).join(" · ")}</p>` : ""}
    ${pricing ? `<p class="sub">${t("ورودی و خروجی به‌ازای یک میلیون توکن", "Input and output per million tokens")} ·
      <bdi>${money(pricing.inputRialsPerMillion*1e6)} / ${money(pricing.outputRialsPerMillion*1e6)}</bdi></p>
      <p class="sub">${t("حداکثر رزرو یک درخواست", "Maximum reservation per request")} ·
      <bdi>${money(paid.maxRequestMicrorials)}</bdi></p>` : ""}
    ${terms && !["held", "unverified"].includes(paid.state) ? `<form id="paid-budget" class="controls">
      ${paidLimitFields().map(([key,label]) => `<label>${label} (${t("ریال", "IRR")})
        <input name="${key}" dir="ltr" type="number" min="1" max="1000000000" step="1" required value="${budget?.[key] ?? ""}"></label>`).join("")}
      <button type="submit" class="outline">${t("تأیید بودجه و اجازهٔ مصرف پولی", "Approve budget and authorize paid use")}</button>
    </form>` : ""}
    ${button("paid-stop", t("توقف اضطراری مصرف پولی", "Emergency stop for paid use"))}
  </section>`;
}

function creatorPaidChatPanel(chat) {
  if (!chat) return "";
  const money = (value) => value === null ? t("نامشخص", "Unknown")
    : new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en", { maximumFractionDigits: 6 }).format(value);
  return `<section class="stack">
    <h3>${t("بودجهٔ آزمایشی چت نبغه", "Nabeghe experimental chat budget")}</h3>
    <p role="status">${chat.status === "configured" ? t("انتخاب دستی فعال است.", "Manual selection is available.")
      : t("مسیر بسته است.", "Route closed.")}</p>
    ${chat.mode === "local" ? `<p>${t("سقف محلی", "Local cap")} <bdi>${money(chat.cumulativeLimitRial)}</bdi> ·
      ${t("سهم مصرف قبلی", "Prior allocation")} <bdi>${money(chat.priorRial)}</bdi> ·
      ${t("سهم هر ارسال", "Allocation per dispatch")} <bdi>${money(chat.requestAllocationRial)}</bdi> ·
      ${t("مصرف سهم محلی", "Local allocation consumed")} <bdi>${money(chat.allocatedRial)}</bdi> ·
      ${t("ماندهٔ محلی", "Local remaining")} <bdi>${money(chat.remainingRial)}</bdi> ${t("ریال", "IRR")}</p>
      <p class="sub">${t("مبلغ برداشت نبغه نامشخص است. سقف محلی برداشت نبغه را محدود نمی‌کند.",
        "Nabeghe charges are unknown. The local cap does not limit Nabeghe debits.")}</p>`
      : `<p>${t("هزینهٔ قبلی", "Prior charges")} <bdi>${money(chat.priorRial)}</bdi> ·
        ${t("برداشت تأییدشده", "Confirmed debit")} <bdi>${money(chat.chargedRial)}</bdi> ·
        ${t("رزرو", "Held")} <bdi>${money(chat.heldRial)}</bdi> ·
        ${t("مانده", "Remaining")} <bdi>${money(chat.remainingRial)}</bdi> ${t("ریال", "IRR")}</p>`}
    ${chat.last ? `<pre dir="ltr">${safe(JSON.stringify(chat.last, null, 2))}</pre>` : ""}
    ${!chat.stopped ? button("paid-stop", t("توقف اضطراری مصرف پولی", "Emergency stop for paid use")) : ""}
  </section>`;
}

function nabegheSmokePanel(smoke) {
  if (!smoke) return "";
  const armed = smoke.state === "armed";
  return `<section class="stack" id="nabeghe-web-smoke">
    <h3>${t("آزمون یک‌بارهٔ نبغه", "One-shot Nabeghe test")}</h3>
    <p><bdi>nabeghe/cheap</bdi> · ${t("حد درخواست ۱۰۰ توکن خروجی", "Requested maximum 100 output tokens")}</p>
    <p>${t("سقف مالی اعلام‌شده در پنل نبغه", "Attested Nabeghe-side limit")} · <bdi>${safe(String(smoke.maxSpendableRial))}</bdi>
      ${t("ریال. جارویس سقف برداشت ارائه‌دهنده را اعمال نمی‌کند.", "IRR. JARVIS does not enforce the provider debit ceiling.")}</p>
    ${armed ? `<p>${safe(smoke.prompt)}</p>
      ${button("nabeghe-web-smoke", t("تأیید و ارسال یک درخواست پولی", "Authorize and send one paid request"), "outline")}`
      : `<p role="status">${t("مجوز یک‌باره مصرف شده است.", "The one-shot authorization has been consumed.")}</p>
      ${smoke.reply ? `<p>${safe(smoke.reply)}</p>` : ""}
      <pre dir="ltr">${safe(JSON.stringify(smoke.evidence, null, 2))}</pre>`}
  </section>`;
}

function modelControls() {
  if (modelChoices === null)
    return button("routing-load", t("انتخاب مسیر مدل", "Choose model routing"));
  if (!modelChoices.length) return t("مسیر مدیریتی در دسترس نیست.", "Managed routing is unavailable.");
  const labels = {
    "free-first": t("اولویت رایگان", "Free first"),
    balanced: t("متعادل", "Balanced"),
    quality: t("اولویت کیفیت", "Quality"),
    manual: t("دستی", "Manual"),
  };
  return `<div class="controls">
    <label>${t("مسیر مدل", "Model routing")} <select id="routing-mode">
      ${Object.entries(labels).map(([id, name]) => `<option value="${id}" ${(routingChoice?.strategy ?? "free-first") === id ? "selected" : ""}>${name}</option>`).join("")}
    </select></label>
    ${routingChoice?.strategy === "manual" ? `<label>${t("مدل", "Model")} <select id="routing-route">
      ${modelChoices.map((route) => `<option value="${safe(route.id)}" ${route.id === routingChoice.routeId ? "selected" : ""}>${safe(route.model)}${route.cost === "paid" ? t(" · پولی", " · Paid") : ""}</option>`).join("")}
    </select></label>` : ""}
  </div>`;
}
// ORBIT OS ConversationSidebar. All list, search and mutation actions remain JARVIS actions.
function conversationCatalog() {
  if (!(session?.customer || session?.role === "creator") || review) return "";
  const list = conversationThreads;
  const selected = currentThread;
  return `<section class="surface stack orbit-conversations" aria-labelledby="conversation-catalog-title">
    <h2 id="conversation-catalog-title">${t("گفت‌وگوها", "Conversations")}</h2>
    <p aria-live="polite">${t("گفت‌وگوی فعال", "Active conversation")} · <bdi>${safe(selected?.title ?? t("تاریخچهٔ پیشین", "Previous history"))}</bdi></p>
    ${!list ? button("thread-load", t("نمایش گفت‌وگوها", "Show conversations"), "outline", catalogBusy) : `
      <form id="thread-search" class="controls">
        <label>${t("جست‌وجوی گفت‌وگو", "Search conversations")} <input name="query" type="search" dir="auto" maxlength="120" value="${safe(conversationQuery)}"></label>
        <button type="submit" ${catalogBusy ? "disabled" : ""}>${t("جست‌وجو", "Search")}</button>
      </form>
      <form id="thread-create" class="controls">
        <label>${t("عنوان گفت‌وگوی تازه", "New conversation name")} <input name="title" dir="auto" maxlength="120" required></label>
        <label>${t("پروژه", "Project")} <select name="project">
          <option value="">${t("شخصی", "Personal")}</option>
          ${[...projectIds].map(([name,id]) => `<option value="${safe(id)}" ${name === activeProject ? "selected" : ""}>${safe(name)}</option>`).join("")}
        </select></label>
        <button type="submit" ${sending || catalogBusy ? "disabled" : ""}>${t("ایجاد گفت‌وگو", "Create conversation")}</button>
      </form>
      ${button("thread-previous", t("تاریخچهٔ پیشین", "Previous history"), "outline", !selected || sending || catalogBusy)}
      ${list.length ? `<ul>${list.map((thread) => `<li>${button("thread-open-" + thread.id,
        `<bdi>${safe(thread.title)}${thread.projectId ? " · " + safe(projectName(thread.projectId)) : ""}</bdi>`,
        thread.id === selected?.id ? "primary" : "outline", sending || catalogBusy)}</li>`).join("")}</ul>`
        : `<p>${t("گفت‌وگویی پیدا نشد.", "No conversations found.")}</p>`}
      ${selected ? `<form id="thread-rename" class="controls">
        <label>${t("عنوان گفت‌وگو", "Conversation title")} <input name="title" dir="auto" maxlength="120" required value="${safe(selected.title)}"></label>
        <button type="submit" ${sending || catalogBusy ? "disabled" : ""}>${t("تغییر نام", "Rename")}</button>
        ${button("thread-delete", t("حذف تاریخچهٔ محلی", "Delete local history"), "outline", sending || catalogBusy)}</form>` : ""}
    `}
    <p role="status">${safe(threadFeedback)}</p>
  </section>`;
}
function home() {
  const connected = !review && session?.chatAvailable;
  // ORBIT OS ChatCanvas: independent message scroll area and a docked composer.
  const catalog = conversationCatalog();
  return `<div class="studio orbit-chat${catalog ? "" : " orbit-chat-simple"}">
  ${catalog}<section class="composearea orbit-chat-canvas" aria-label="${t("گفت‌وگو", "Conversation")}">
  <header class="assistant-stage"><div>
    <h1>${turns.length || partialReply ? t("گفت‌وگو", "Conversation") : t("از کجا شروع کنیم؟", "Where shall we begin?")}</h1>
    <p class="sub"><bdi>${safe(currentThread?.title ?? t("فضای شخصی", "Personal workspace"))}</bdi></p>
  </div></header>
  <div class="orbit-message-scroll">
  ${turns.length || partialReply ? "" : `<section class="greeting orbit-empty-chat"><div class="assistant-welcome">
    <div class="starters">${Object.entries(starters())
      .map(([key, [caption]]) => button("prompt-" + key, caption, "starter")).join("")}</div></div></section>`}

 ${historyBefore !== null || historyError ? button("conversation-history", t("بارگیری پیام‌های پیشین", "Load earlier messages")) : ""}
 ${historyError ? `<p role="status">${safe(historyError)}</p>` : ""}
 ${turns.length ? `<ol class="thread" aria-label="${t("پیام‌های گفت‌وگو", "Conversation messages")}">${turns.map(({ message, reply }) => `<li class="turn human"><strong>${t("شما", "You")}</strong><p dir="auto">${safe(message)}</p></li><li class="turn assistant"><strong>${productName()}</strong><p dir="auto">${safe(reply)}</p></li>`).join("")}</ol>` : ""}
 <div class="thread" ${partialReply ? "" : "hidden"} id="stream-reply"><div class="${partialReply ? "turn assistant" : "assistant"}"><p>${safe(partialReply)}</p></div></div></div>
 <div class="orbit-chat-input">${turns.length ? `<div class="starters">${Object.entries(starters())
  .map(([key, [caption]]) => button("prompt-" + key, caption, "starter")).join("")}</div>` : ""}
 <form id="conversation" class="composer glass"><textarea id="draft" dir="auto" maxlength="4000" aria-label="${t("پیام", "Message")}" placeholder="${t("برای جارویس شادوِرس بنویسید…", "Write your message…")}">${safe(draft)}</textarea>
 ${connected && guideDraft ? `<div class="controls"><p><bdi>${safe(guideDraft)}</bdi></p>
 ${button("guide-use-draft", t("جایگزینی پیش‌نویس با این پرسش", "Replace draft with this question"))}</div>` : ""}
 ${connected && selectedMemory ? `<div class="controls selected-memory"><bdi>${t("یادداشت همراه این پیام به مدل تنظیم‌شده ارسال می‌شود", "Note sent to the configured model with this message")} · ${safe(selectedMemory.text)}</bdi>${button("memory-unselect", t("برداشتن یادداشت", "Remove selected note"))}</div>` : ""}
 ${(session?.role === "creator" || session?.customer) && !review && !selectedMemory ? memoryComposer() : ""}
 ${connected ? modelControls() : ""}
 <div class="controls">${button("codex-draft", t("دستور Codex", "Codex prompt"), "textbtn")}</div>
 ${codexDraft ? `<section class="stack codex-preview"><label for="codex-preview">${t("پیش‌نمایش دستور Codex", "Codex prompt preview")}</label>
 <textarea id="codex-preview" dir="auto" readonly>${safe(codexDraft)}</textarea>
 <div class="controls">${button("codex-use", t("جایگزینی پیش‌نویس", "Replace draft"))}
 ${button("codex-dismiss", t("بستن", "Close"))}</div></section>` : ""}

 ${actionComposer()}
 <div id="attachments">${files.map((f, i) => `<span class="chip"><bdi>${safe(f.name)}</bdi>${button("remove-" + i, icon("close"), "remove")}</span>`).join("")}</div>
 <div class="tools">${button("attach", icon("attach"), "iconbtn")}<input type="file" multiple id="file" hidden>${button("save-draft", icon("layers") + t("ذخیرهٔ پیش‌نویس", "Save draft"), "textbtn")}
 ${button("voice", icon("wave") + label("voice"), "voicebtn")}<button type="submit" class="primary send" ${(connected || (!review && session && (adaptiveIntent(draft) || businessIntent(draft)))) && !sending ? "" : "disabled"} aria-label="${t("ارسال", "Send")}">${icon("send")}</button></div></form>
 ${textRun ? button("chat-stop", t("توقف پاسخ", "Stop response")) : ""}
 ${connected && !sending && retryMessage === draft.trim()
   ? button("chat-retry", t("تلاش دوباره برای همین پیام", "Retry this message")) : ""}
 ${textLatency?.firstTextMs != null ? `<p class="sub">${t("زمان تا نخستین متن", "Time to first text")} · ${textLatency.firstTextMs} ms</p>` : ""}
 <p class="status" role="status" aria-live="polite">${sending ? t("جارویس در حال آماده‌کردن پاسخ است…", "JARVIS is preparing a reply…") : safe(chatFeedback || (connected ? "" : offline()))}</p></div></section>
 <aside class="library orbit-chat-context surface stack"><h2>${t("زمینهٔ گفت‌وگو", "Conversation context")}</h2>
 <p class="sub"><bdi>${safe(currentThread?.projectId ? projectName(currentThread.projectId) : activeProject || t("فضای شخصی", "Personal workspace"))}</bdi></p>
 <div class="shortcuts">${["history", "projects", "memory", "files", "gallery"].map((k) => button("tab-" + k, icon(glyph[k]) + "<span>" + label(k) + "</span>", "shortcut")).join("")}</div></aside></div>`;
}
function title(k) {
  return `<div class="pagetitle">${crystalIcon(pageGlyph[k])}<h1>${label(k)}</h1></div>`;
}
function voiceChecklist() {
  const permission = {
    granted: t("اجازه داده شده", "Allowed"), prompt: t("هنوز پرسیده نشده", "Ask on use"),
    denied: t("مسدود است", "Blocked"), unknown: t("مرورگر گزارش نداد", "Browser did not report it"),
  };
  return `<details class="stack"><summary>${t("راهنمای آمادگی Safari در iPhone", "iPhone Safari readiness checklist")}</summary>
    <ol>
      <li>${t("جارویس را مستقیم در Safari و با HTTPS باز کنید و صفحه را در پیش‌زمینه نگه دارید.",
        "Open JARVIS directly in Safari over HTTPS and keep the page in the foreground.")}</li>
      <li>${t("از منوی صفحه، تنظیمات همین وب‌سایت را باز کنید و دسترسی میکروفون را روی «پرسش» یا «اجازه» بگذارید. پس از تغییر، صفحه را بارگذاری مجدد کنید.",
        "Open this site's settings in Safari’s page menu and set Microphone to Ask or Allow. Reload after changing it.")}</li>
      <li>${t("پشتیبانی محلی فارسی را بررسی کنید. در صورت امکان، برای بررسی واقعی صدای ورودی از «آزمایش میکروفون» استفاده کنید.",
        "Check local Persian support. When available, use Test microphone to check actual input.")}</li>
      <li>${t("اگر بازشناسی در مرورگر در دسترس نیست، در صورت پشتیبانی دستگاه از دیکتهٔ فارسی صفحه‌کلید استفاده کنید. اگر صدای فارسی نصب نیست، پاسخ را در بخش متن بخوانید.",
        "If browser recognition is unavailable, use your keyboard’s Persian dictation if supported. Read the text reply if a Persian voice is not installed.")}</li>
    </ol>
    ${voiceReadiness && !voiceReadiness.pending ? `<p id="voice-microphone-capability">
      ${t("رابط میکروفون در محیط امن", "Microphone API in a secure context")} ·
      ${voiceReadiness.capture ? t("موجود", "Available") : t("تأیید نشد", "Unconfirmed")}
      · ${t("مجوز میکروفون", "Microphone permission")} · ${permission[voiceReadiness.permission]}</p>
      <p id="voice-camera-capability">${t("رابط دوربین", "Camera API")} ·
        ${voiceReadiness.camera ? t("موجود", "Available") : t("تأیید نشد", "Unconfirmed")}
        · ${t("مجوز دوربین", "Camera permission")} · ${permission[voiceReadiness.cameraPermission]}</p>
      <p id="voice-screen-capability">${t("رابط اشتراک صفحه", "Screen sharing API")} ·
        ${voiceReadiness.screen
          ? t("انتخاب صفحه با تأیید مرورگر", "Choose a screen in the browser prompt")
          : t("بارگذاری نماگرفت در بینایی", "Upload a screenshot in Vision")}</p>` : ""}
    <p class="sub">${t("این بررسی قابلیت گزارش‌شدهٔ مرورگر را نشان می‌دهد. پذیرش تماس صوتی فارسی به آزمون واقعی روی دستگاه نیاز دارد.",
      "This check reports browser capability. End-to-end Persian voice requires a real device test.")}</p></details>`;
}
const creatorPrimaryVoice = () => !review && session?.role === "creator" && !session.customer &&
  (page === "main" || page === "voice");
const primaryVoiceCaption = () => creatorPrimaryVoice() ? t("صحبت با جارویس", "Talk to JARVIS")
  : voiceConnected() ? t("صحبت به فارسی", "Speak Persian") : t("آزمایش میکروفون", "Test microphone");
function voiceMic(canCapture, caption = primaryVoiceCaption()) {
  return button("mic", crystalIcon("speech") + `<span class="voice-mic-label">${caption}</span>`,
    "mic-check voice-main-control", !canCapture);
}
function voiceFallback() {
  const platform = voiceCapabilities().platform;
  const instruction = platform.startsWith("ios")
    ? t("در صورت پشتیبانی، دیکته را در تنظیمات ← عمومی ← صفحه‌کلید فعال کنید. صفحه‌کلید فارسی را باز کنید و میکروفون آن را بزنید.",
      "If supported, enable Dictation in Settings → General → Keyboard. Open the Persian keyboard and tap its microphone.")
    : t("اگر صفحه‌کلید دستگاه از دیکتهٔ فارسی پشتیبانی می‌کند، میکروفون آن را بزنید یا پیام را بنویسید.",
      "If your keyboard supports Persian dictation, tap its microphone. You can also type the message.");
  return `<form id="voice-keyboard" class="stack" hidden>
    <p>${instruction} ${t("دیکته تابع تنظیمات حریم خصوصی دستگاه است.", "Dictation follows your device’s privacy settings.")}</p>
    <label>${t("متن گفتار", "Dictated text")}<textarea id="voice-keyboard-text" dir="auto" maxlength="4000" rows="2" required></textarea></label>
    <button type="submit">${t("ارسال متن بازبینی‌شده", "Send reviewed transcript")}</button>
    ${voiceCapabilities().localProbe ? button("voice-browser-recognize",
      t("استفاده از سرویس گفتار مرورگر", "Use browser speech service"), "outline") : ""}
  </form>`;
}
function voicePlayback() {
  return `<span id="voice-playback" hidden>${button("voice-play-reply", t("پخش پاسخ با صدای دستگاه", "Play reply with device voice"))}</span>`;
}
function businessCommand() {
  const canCapture = microphoneAvailable() && !session?.voicePaused && !session?.customer;
  const canSubmit = Boolean(businessDraft.trim() && (session?.chatAvailable || businessIntent(businessDraft))) && !sending;
  return `<aside class="business-command business-glass voice-stage" data-state="${demoState}" aria-labelledby="business-jarvis">
    <div class="business-hologram">${assistantPortrait(demoState)}</div>
    <div class="business-identity">
      <strong id="business-jarvis" dir="ltr">JARVIS</strong>
      <p>${t("دستیار هوشمند شادوِرس","SHADVERSE AI assistant")}</p>
    </div>
    <div class="business-command-controls">
      <div class="business-wave">${crystalWaves()}${voiceMic(canCapture,t("فرمان صوتی","Voice command"))}${crystalWaves()}</div>
      <p id="state-title" aria-live="polite"></p>
      <div class="signal-meter" hidden>
        <meter aria-label="${t("دامنهٔ صدا","Audio level")}" min="0" max="1"></meter>
        <meter aria-label="${t("طیف صدا","Spectrum")}" min="0" max="1"></meter>
      </div>
      <form id="business-command">
        <span class="business-keyboard" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M7 15h10"/></svg></span>
        <textarea id="business-draft" rows="1" maxlength="4000" dir="auto" placeholder="${t("مثال: گزارش مالی هفتگی","Example: weekly business report")}" aria-label="${t("فرمان متنی","Text command")}">${safe(businessDraft)}</textarea>
        <button type="submit" ${canSubmit ? "" : "disabled"} aria-label="${t("ارسال فرمان","Send command")}">${icon("send")}</button>
      </form>
      <p id="audio-status" role="status"></p>
      <div id="voice-turn-text" hidden><p id="voice-transcript" dir="auto" hidden></p><p id="voice-reply" dir="auto" hidden></p>
        <span id="voice-edit" hidden>${button("voice-edit-transcript",t("ویرایش متن فرمان","Edit command text"))}</span>${voicePlayback()}
      </div>
      ${session && !session.customer ? voiceFallback() : ""}
      <div id="stream-reply" ${businessReply || partialReply ? "" : "hidden"} aria-live="polite"><div><p dir="auto">${safe(partialReply || businessReply)}</p></div></div>
      ${textRun ? button("chat-stop",t("توقف پاسخ","Stop response")) : ""}
      <p class="business-command-status" role="status">${safe(businessFeedback || (!canCapture
        ? t("در این نشست از فرمان متنی استفاده کنید.","Use text commands in this session.") : !session?.chatAvailable
          ? t("فرمان‌های گزارش به‌صورت محلی اجرا می‌شوند.","Report commands run locally.") : ""))}</p>
    </div>
  </aside>`;
}
function voice() {
  const flagship = page === "main";
  const stateLabel = (key) => t(...voiceStates[key]);
  const canCapture = microphoneAvailable() && !session?.voicePaused && !session?.customer;
  return `<section class="voice-stage ${flagship ? "xvi-assistant" : "cinematic-voice"}" data-state="${demoState}" aria-labelledby="voice-title">
    ${flagship ? `<img class="xvi-environment" src="${environmentArtwork}" decoding="async" alt="" fetchpriority="high">
    <div class="xvi-atmosphere" aria-hidden="true"></div>` : ""}
    <header class="voice-heading"><h1 id="voice-title" ${flagship ? 'dir="ltr"' : ""}>${flagship ? crystalWaves() + "<span>JARVIS</span>" + crystalWaves() : label("voice")}</h1></header>
    <div class="voice-chamber">
      ${flagship ? `<div class="xvi-orbits" aria-hidden="true"><i></i><i></i><i></i></div>
        ${assistantPortrait(demoState)}
        ${flagshipPanels(canCapture)}` :
        `<div class="voice-aperture" aria-hidden="true"></div>${assistantPortrait(demoState)}`}
      <div class="voice-indicator"><i aria-hidden="true"></i><h2 id="state-title" aria-live="polite">${stateLabel(demoState)}</h2></div>
    </div>
    <div class="voice-dock glass">
      <div class="audio-buttons">
        ${flagship ? crystalWaves() : ""}
        <div class="voice-mic">
          ${voiceMic(canCapture)}
        </div>
        ${flagship ? crystalWaves() : ""}
        ${review ? button("sample", icon("wave") + t("پخش نمونهٔ انگلیسی", "Play voice sample"), "mic-check") : ""}
        ${flagship ? "" : button("main", icon("chat") + t("گفت‌وگوی متنی", "Text chat"), "voice-text-control")}
      </div>
      ${flagship ? flagshipDock() : ""}
      <div class="voice-levels">
        <div class="signal-meter" hidden>
          <label>${t("دامنهٔ صدا", "Audio level")}<meter min="0" max="1" value="0"></meter></label>
          <label>${t("طیف صدا", "Spectrum")}<meter min="0" max="1" value="0"></meter></label>
        </div>
      </div>
      <div class="voice-copy">
        ${!flagship && voiceConnected() ? modelControls() : ""}
        <p class="voice-note">${voiceConnected()
          ? creatorPrimaryVoice()
            ? t("میکروفون اصلی، گفت‌وگوی پیوسته با صدای جارویس را با اجازهٔ شما آغاز می‌کند.",
              "The main microphone starts continuous JARVIS voice with your consent.")
            : t("از بازشناسی فارسی مرورگر یا دیکتهٔ صفحه‌کلید استفاده کنید.", "Use browser recognition or keyboard dictation.")
          : t("گفت‌وگوی صوتی زنده در این نشست در دسترس نیست.", "Live voice conversation is unavailable in this session.")}</p>
        ${!canCapture ? `<p>${errorText(session?.voicePaused ? "feature_paused" : "speech_mic")}</p>` : ""}
        ${!review && session && !session.customer && !session.voicePaused ? button("voice-dictate", t("گفتار برای بازبینی", "Dictate for review")) : ""}
        ${voiceConnected() && session?.duplexVoice && duplexAudioAvailable()
          ? button("voice-duplex", t("گفت‌وگوی پیوسته با صدای جارویس", "Continuous conversation with JARVIS voice"), "outline") : ""}
        ${voiceConnected() && session?.role === "creator" && (!session.duplexVoice || !duplexAudioAvailable())
          ? `<p class="sub">${errorText(session.duplexVoice ? "duplex_device" : "duplex_unavailable")}</p>` : ""}
        ${creatorPrimaryVoice() && voiceConnected() && canCapture
          ? button("voice-device-turn", t("یک نوبت با گفتار دستگاه", "One turn with device speech"), "outline") : ""}
        ${voiceConnected() && canCapture ? button("mic-continuous", t("گفت‌وگوی پیوسته با صدای دستگاه", "Continuous conversation with device voice"), "outline") : ""}
        ${voiceConnected() ? button("voice-device-playback", deviceVoice
          ? t("خاموش کردن پخش خودکار با صدای دستگاه", "Turn off automatic device playback")
          : t("پخش خودکار با صدای دستگاه", "Use automatic device playback"), "outline") : ""}
        ${session && !review ? button("voice-readiness", t("بررسی پشتیبانی محلی فارسی", "Check local Persian support"), "outline", voiceReadiness?.pending || Boolean(voiceRun) || audioOpening) : ""}
        ${voiceReadiness && !voiceReadiness.pending ? `<p role="status" id="voice-readiness">
          ${t("بازشناسی محلی", "Local recognition")} · ${voiceReadiness.recognition ? t("موجود", "Available") : t("تأیید نشد", "Unconfirmed")}
          · ${t("صدای محلی", "Local voice")} · ${voiceReadiness.playback ? t("موجود", "Available") : t("تأیید نشد", "Unconfirmed")}
        </p>` : ""}
        <p class="notice" id="audio-status" role="status">${safe(micState)}</p>
      </div>
    </div>
    ${review ? "" : `<section class="surface stack" id="voice-turn-text" hidden aria-label="${t("متن نوبت صوتی", "Voice turn text")}">
      <p id="voice-transcript" dir="auto" hidden></p>
      <p id="voice-reply" dir="auto" hidden></p>
      <div class="controls">
        <span id="voice-edit" hidden>${button("voice-edit-transcript", t("ویرایش در گفت‌وگوی متنی", "Edit in text chat"))}</span>
        ${voicePlayback()}
        <span id="voice-retry" hidden>${button("voice-retry-transcript", t("ارسال دوبارهٔ همین متن", "Retry this transcript"))}</span>
        ${session?.role === "creator" ? button("voice-use-image",
          t("انتخاب تصویر برای این پرسش", "Choose an image for this question")) : ""}
      </div>
    </section>`}
    ${session && !review && !session.customer ? voiceFallback() : ""}
    <div class="voice-tools">${session && !review ? voiceChecklist() : ""}${review ? `<details class="voice-review-modes" ${flagship ? "" : "open"}><summary>${t("آزمایش حالت‌های حرکت", "Test motion states")}</summary>
      <div class="modes" role="group" aria-label="${t("حالت‌های نمایشی", "Demonstration states")}">${Object.keys(voiceStates)
        .map((key) => `<button type="button" data-action="demo-${key}" aria-pressed="${key === demoState}">${stateLabel(key)}</button>`)
        .join("")}</div>
    </details>` : ""}
    <a class="voice-credits" href="./identity/VOICE-NOTICES.txt" target="_blank" rel="noopener">${t("منابع و مجوزها", "Sources and licenses")}</a></div>
  </section>`;
}
function syncVoice() {
  clearInterval(meterTimer);
  const stage = app.querySelector(".voice-stage");
  if (!stage) return;
  const meters = stage.querySelector(".signal-meter");
  meters.hidden = signal.mode === "off" && !duplexAudio;
  if (!meters.hidden) {
    const elements = meters.querySelectorAll("meter");
    meterTimer = setInterval(() => {
      const levels = readVoiceSignal();
      elements.forEach((m, i) => (m.value = levels[i]));
    }, 100);
  }
  if (demoState === "idle" && !review && !voiceConnected() && signal.mode === "off")
    demoState = session?.chatConnection === "paused" ? "paused" : "disconnected";
  stage.dataset.state = demoState;
  const portrait = stage.querySelector(".portrait");
  if (portrait) portrait.dataset.state = demoState;
  head?.setState(demoState);
  stage.querySelector("#state-title").textContent =
    demoState === "disconnected" && !review
      ? page === "business" ? t("گزارش محلی", "Local reporting") : t("مدل گفت‌وگو در دسترس نیست", "Chat model unavailable")
      : voiceRun && demoState === "speaking" ? t("در حال صحبت", "Speaking") : t(...voiceStates[demoState]);
  for (const b of stage.querySelectorAll(".modes button"))
    b.setAttribute("aria-pressed", String(b.dataset.action === "demo-" + demoState));
  stage.querySelector("#audio-status").textContent = micState;
  for (const [id, text] of [["voice-transcript", voiceTranscript], ["voice-reply", voiceReply]]) {
    const output = stage.querySelector("#" + id);
    if (output) {
      output.textContent = text;
      output.hidden = !text;
    }
  }
  const textTurn = stage.querySelector("#voice-turn-text");
  if (textTurn) textTurn.hidden = !voiceTranscript && !voiceReply;
  const edit = stage.querySelector("#voice-edit");
  const retry = stage.querySelector("#voice-retry");
  if (edit) edit.hidden = !voiceTranscript || Boolean(voiceRun);
  if (retry) {
    retry.hidden = (!voiceRetry && !voiceDraftReady) || !voiceConnected() || Boolean(voiceRun);
    retry.querySelector("button").textContent = voiceDraftReady
      ? t("ارسال متن بازبینی‌شده", "Send reviewed transcript")
      : t("ارسال دوبارهٔ همین متن", "Retry this transcript");
  }
  const conversationMode = stage.querySelector('[data-action="voice-duplex"]');
  if (conversationMode) {
    conversationMode.setAttribute("aria-pressed", String(Boolean(duplexAudio)));
    conversationMode.textContent = duplexAudio ? t("پایان گفت‌وگوی پیوسته", "End continuous conversation")
      : t("گفت‌وگوی پیوسته با صدای جارویس", "Continuous conversation with JARVIS voice");
  }
  const keyboard = stage.querySelector("#voice-keyboard");
  if (keyboard) keyboard.hidden = !voiceKeyboard || Boolean(voiceRun);
  const playback = stage.querySelector("#voice-playback");
  if (playback) playback.hidden = !voiceReply || Boolean(voiceRun) || session?.voicePaused;
  const dictate = stage.querySelector('[data-action="voice-dictate"]');
  if (dictate) dictate.disabled = Boolean(voiceRun) || audioOpening;
  for (const [action, mode, ico, off] of [
    ["mic", "mic", "mic", page === "business" ? t("فرمان صوتی", "Voice command") : primaryVoiceCaption()],
    ["sample", "sample", "wave", t("پخش نمونهٔ انگلیسی", "Play voice sample")],
  ]) {
    const b = stage.querySelector('[data-action="' + action + '"]');
    if (!b) continue;
    const stop = mode === "mic" ? t("قطع میکروفون", "Stop microphone") : t("توقف پخش", "Stop playback");
    const active = signal.mode === mode || (mode === "mic" && Boolean(voiceRun));
    const caption = voiceRun && mode === "mic" ? t("لغو نوبت", "Cancel turn") : active ? stop : off;
    if (mode === "mic") b.querySelector(".voice-mic-label").textContent = caption;
    else b.innerHTML = icon(ico) + caption;
    b.setAttribute("aria-pressed", String(active));
  }
}
const privateProjects = () => Boolean(session && !review && page === "workspace" && tab === "projects");
const workspaceMemory = () => Boolean(session && !review && page === "workspace" && tab === "memory");
const memoryScope = () => projectIds.get(activeProject) ?? null;
const voiceConnected = () => Boolean(session?.chatAvailable && !session.customer && !session.voicePaused);
const meetingsAllowed = () => Boolean(session?.role === "creator" || (session?.entitlement ?? session?.membership)?.limits.meetings);
const chatScope = () => currentThread ? currentThread.projectId : memoryScope();
const projectName = (id) => [...projectIds].find(([, value]) => value === id)?.[0] ?? t("پروژه", "Project");
const memoryPath = (projectId, exportNotes = false, includePolicy = false) => {
  const params = new URLSearchParams();
  if (projectId !== null) params.set("project", projectId);
  if (exportNotes) params.set("export", "1");
  if (includePolicy) params.set("policy", "1");
  return "memory" + (params.size ? "?" + params : "");
};
const visibleNotes = () => loadedMemoryScope === memoryScope() ? memoryNotes : [];
const workspaceDocuments = () => Boolean(session && !review && page === "workspace" && tab === "files");
function downloadArtifact(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function workspaceItems() {
  if (tab === "projects") return projects.map((name) => ({ name }));
  if (workspaceMemory()) return visibleNotes().map((note) => ({ ...note, name: note.text }));
  if (workspaceDocuments()) return loadedDocumentScope === memoryScope() ? privateDocuments ?? [] : [];
  const items =
    {
      history: savedDrafts,
      memory: notes,
      files: resources,
      gallery: resources.filter((f) => f.url),
    }[tab] || [];
  return items.filter((f) => !activeProject || f.project === activeProject);
}
function listItems() {
  const all = workspaceItems();
  const rows = all
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  if (!rows.length)
    return `<p class="empty">${query ? t("موردی پیدا نشد.", "No matches.") : t("این بخش در نشست فعلی خالی است.", "This section is empty in this session.")}</p>`;
  return rows
    .map(
      ({ item, i }) =>
        `<div class="work-row">${item.url ? `<img src="${item.url}" alt="">` : icon(glyph[tab])}<bdi>${safe(item.name)}</bdi>${workspaceMemory()
          ? button("memory-edit-" + item.id, t("ویرایش", "Edit"), "outline") +
            button("memory-delete-" + item.id, t("حذف", "Delete"), "outline") +
            (session?.chatAvailable ? button("memory-share-" + item.id, t("انتخاب برای پیام بعدی", "Select for next message"), "outline") : "")
          : workspaceDocuments()
            ? button("document-view-" + item.id, t("پیش‌نمایش", "Preview"), "outline") +
              `<a class="outline" href="/api/documents?id=${encodeURIComponent(item.id)}">${t("دریافت", "Download")}</a>` +
              button("document-delete-" + item.id, t("حذف", "Delete"), "outline")
            : tab === "history" || tab === "projects" ? button("open-item-" + i, icon("arrow") + t("باز کردن", "Open"), "outline") : ""}
          ${tab === "history" ? button("draft-export-" + i, t("دریافت سند", "Download document"), "outline") : ""}
          ${privateProjects() && projectIds.has(item.name) ? button("project-tasks-" + i, t("وظایف", "Tasks"), "outline") : ""}</div>`,
    )
    .join("");
}
const reminderDate = (value) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(value);
function remindersSection() {
  if (!privateProjects() || !dueReminders.length) return "";
  return `<section class="surface stack">
    <h3>${t("یادآورهای سررسیدشده", "Due reminders")}</h3>
    ${dueReminders.map(({ id, project, title, due }) => `<div class="work-row"><bdi>${safe(project)} · ${safe(title)}</bdi><bdi>${safe(reminderDate(due))}</bdi>${button("reminder-ack-" + id, t("دیدم", "Acknowledge"))}</div>`).join("")}
  </section>`;
}
function projectTasks() {
  if (!privateProjects() || !taskView) return "";
  const { name, tasks, busy, error, input, editId, reminderId, reminderInput } = taskView;
  // ORBIT OS KanbanBoard column, count and scroll stack. JARVIS has two task states.
  const renderTask = (task) => {
    const completed = task.completed !== null;
    return `<div class="work-row"><bdi>${safe(task.title)}</bdi>
      ${button("task-edit-" + task.id, t("ویرایش عنوان", "Edit title"), "outline", busy)}
      <span>${completed ? t("انجام شد", "Completed") : t("باز", "Open")}</span>
      ${task.due === null ? "" : `<bdi>${safe(reminderDate(task.due))}</bdi>`}
      ${!completed ? button("workflow-followup-" + task.id, t("زمان‌بندی پیگیری", "Schedule follow-up"), "outline", busy) : ""}
      ${button("task-toggle-" + task.id, completed ? t("بازگشایی", "Reopen") : t("تکمیل", "Complete"), "outline", busy)}
      ${completed ? "" : button("reminder-edit-" + task.id, t("تنظیم یادآور", "Set reminder"))}
      ${task.due === null ? "" : button("reminder-cancel-" + task.id, t("لغو یادآور", "Cancel reminder"), "outline", busy)}</div>
      ${reminderId !== task.id || completed ? "" : `<div class="controls">
      <label class="field"><input id="reminder-due" type="datetime-local" value="${safe(reminderInput)}" aria-label="${t("زمان محلی یادآور", "Reminder local time")}"></label>
      ${button("reminder-save", t("ذخیرهٔ یادآور", "Save reminder"), "outline", busy)}
      ${button("reminder-close", t("انصراف", "Close reminder editor"))}</div>`}`;
  };
  const lanes = [[false, t("باز", "Open")], [true, t("انجام‌شده", "Completed")]];
  return `<section class="surface stack" aria-busy="${busy}">
    <h3>${t("وظایف پروژه", "Project tasks")} · <bdi>${safe(name)}</bdi></h3>
    ${session.chatAvailable && (session.customer || session.role === "creator") ? button("task-project-chat", t("گفت‌وگوی پروژه", "Project conversation"), "outline", sending) : ""}
    <div class="controls">${button("tasks-close", t("بستن وظایف", "Close tasks"), "outline")}
    <label class="field"><input id="task-title" dir="auto" maxlength="200" value="${safe(input)}" aria-label="${t("عنوان وظیفه", "Task title")}" placeholder="${t("عنوان وظیفه", "Task title")}"></label>
    ${button("task-add", editId ? t("ذخیرهٔ عنوان", "Save title") : t("افزودن وظیفه", "Add task"), "outline", busy)}
    ${editId ? button("task-edit-cancel", t("انصراف", "Cancel"), "outline", busy) : ""}</div>
    ${error ? `<p role="status">${safe(error)}</p>` : ""}
    <div class="orbit-kanban">${lanes.map(([done, caption]) => {
      const items = tasks.filter((task) => (task.completed !== null) === done);
      return `<section class="orbit-kanban-lane"><header><h4>${caption}</h4><bdi>${items.length}</bdi></header>
        <div class="orbit-kanban-stack">${items.map(renderTask).join("") || (!busy && !error ? `<p class="empty">${t("وظیفه‌ای در این وضعیت نیست.", "No tasks in this status.")}</p>` : "")}</div></section>`;
    }).join("")}</div></section>`;
}
function workflowPanel() {
  if (!privateProjects()) return "";
  if (!workflowState) return button("workflow-open", t("خلاصه‌های زمان‌بندی‌شده", "Scheduled summaries"));
  const stateText = {
    scheduled: t("زمان‌بندی‌شده", "Scheduled"),
    completed: t("انجام‌شده", "Completed"),
    canceled: t("لغوشده", "Canceled"),
  };
  return `<section class="surface stack">
    <h3>${t("خلاصه‌های زمان‌بندی‌شدهٔ پروژه", "Scheduled project summaries")}</h3>
    ${workflowState.notifications.length ? `<div class="stack"><h4>${t("اعلان‌ها", "Notifications")}</h4>
      ${workflowState.notifications.map((notice) => `<div class="work-row"><bdi>${safe(notice.project)} ·
        ${notice.result.task ? safe(notice.result.task) : `${notice.result.completed} / ${notice.result.total}`}</bdi>
        <bdi>${safe(reminderDate(notice.created))}</bdi>
        ${button("workflow-ack-" + notice.id, t("دیدم", "Acknowledge"))}</div>`).join("")}</div>` : ""}
    <div class="controls">
      ${workflowTask ? `<bdi>${t("پیگیری وظیفه", "Task follow-up")} · ${safe(workflowTask.title)}</bdi>
        ${button("workflow-reset", t("انتخاب خلاصهٔ پروژه", "Switch to project summary"))}` : ""}
      <label>${t("پروژه", "Project")} <select id="workflow-project" ${workflowTask ? "disabled" : ""}>
        ${projects.map((name) => `<option value="${safe(projectIds.get(name))}" ${name === activeProject ? "selected" : ""}>${safe(name)}</option>`).join("")}
      </select></label>
      <label class="field"><input id="workflow-due" type="datetime-local" aria-label="${t("زمان شروع", "Start time")}"></label>
      <select id="workflow-cadence" aria-label="${t("تکرار", "Repeat")}" >
        <option value="once">${t("یک‌بار", "Once")}</option>
        <option value="daily">${t("هر ۲۴ ساعت", "Every 24 hours")}</option>
      </select>
      ${workflowTask ? "" : `<label><input id="workflow-notify" type="checkbox"> ${t("اعلان در فضای کار", "Notify in Workspace")}</label>`}
      ${button("workflow-schedule", workflowTask ? t("زمان‌بندی پیگیری", "Schedule follow-up") : t("زمان‌بندی خلاصه", "Schedule summary"), "outline", !projects.length)}
      ${button("workflow-refresh", t("تازه‌سازی", "Refresh"))}
      ${button("workflow-pause", workflowState.paused ? t("ازسرگیری اجرا", "Resume jobs") : t("توقف اجرا", "Pause jobs"))}
      ${workflowState.workflows.some(({ status }) => status !== "scheduled") ? button("workflow-clear", t("پاک‌کردن سوابق پایان‌یافته", "Clear finished history")) : ""}
    </div>
    ${workflowState.paused ? `<p>${t("اجرای خودکار برای این حساب متوقف است.", "Background execution is paused for this account.")}</p>` : ""}
    ${workflowState.workflows.map((job) => `<div class="work-row"><bdi>${safe(job.name)} · ${stateText[job.status]}</bdi>
      ${job.nextDue === null ? "" : `<bdi>${safe(reminderDate(job.nextDue))}</bdi>`}
      ${job.taskTitle ? `<bdi>${safe(job.taskTitle)}</bdi>` : ""}
      ${job.result && !job.taskTitle ? `<bdi>${t("آخرین خلاصه", "Latest summary")} · ${job.result.completed} / ${job.result.total} ${t("انجام‌شده", "completed")}</bdi>` : ""}
      ${job.status === "scheduled" ? button("workflow-cancel-" + job.id, t("لغو", "Cancel")) : ""}
    </div>`).join("")}
  </section>`;
}
function documentFindings(results) {
  return results.map(({ name, passages, tables, truncated, image, limitation, sourceId }) => `<section class="stack">
    <h3><bdi>${safe(name)}</bdi></h3>
    ${sourceId ? `<a href="/api/documents?id=${encodeURIComponent(sourceId)}">${t("دریافت سند منبع", "Download source document")}</a>` : ""}
    ${image ? `<p>${t("اندازهٔ تصویر", "Image dimensions")} · ${image.width} × ${image.height}</p>` : ""}
    ${passages.map(({ label, text }) => `<p><bdi>${safe(label)} · ${safe(text)}</bdi></p>`).join("")}
    ${tables.map(({ label, rowCount, columns }) => `<div><bdi>${safe(label)} · ${rowCount} ${t("ردیف", "rows")}</bdi>
      <ul>${columns.map((column) => `<li><bdi>${safe(column.label)} · ${t("تعداد", "Count")} ${column.count} · ${t("مجموع", "Total")} ${column.total ?? "—"} · ${column.min}–${column.max}</bdi></li>`).join("")}</ul></div>`).join("")}
    ${limitation === "pdf_no_text" ? `<p>${t("این PDF متن قابل استخراج ندارد. متن‌خوانی تصویری (OCR) در دسترس نیست.", "This PDF has no extractable text. OCR is unavailable.")}</p>` : ""}
    ${!limitation && !passages.length && !image && !tables.length ? `<p>${t("متن قابل استنادی پیدا نشد.", "No supporting text was found.")}</p>` : ""}
    ${truncated ? `<p>${t("بخشی از محتوا به دلیل محدودیت پردازش حذف شد.", "Processing limits omitted part of the content.")}</p>` : ""}
  </section>`).join("");
}
function documentPanel() {
  if (!documentPreview || loadedDocumentScope !== memoryScope()) return "";
  const id = encodeURIComponent(documentPreview.id);
  const ocr = documentFormats.ocr;
  const canOcr = ocr?.languages.length && (/[.](?:png|jpe?g|webp)$/iu.test(documentPreview.name) ||
    (ocr.pdf && /[.]pdf$/iu.test(documentPreview.name)));
  const ocrResult = documentOcr?.sourceId === documentPreview.id ? documentOcr : null;
  return `
    ${typeof documentPreview.text === "string"
      ? `<label class="field document-preview"><bdi>${safe(documentPreview.name)}</bdi>
        <textarea readonly rows="8" dir="auto" aria-label="${t("متن فایل", "File contents")}">${safe(documentPreview.text)}</textarea></label>`
      : documentPreview.localAsset ? `<bdi>${safe(documentPreview.name)}</bdi>` : documentFindings([documentPreview])}
    ${canOcr ? `<form id="document-ocr" class="controls">
      <label>${t("زبان OCR", "OCR language")} <select name="language">${ocr.languages.map((language) =>
        `<option value="${language}" ${ocrResult?.language === language ? "selected" : ""}>${language === "fas" ? t("فارسی", "Persian") : t("انگلیسی", "English")}</option>`).join("")}</select></label>
      <label>${t("جست‌وجو در متن استخراج‌شده", "Search extracted text")} <input name="query" dir="auto" maxlength="120"></label>
      <button type="submit" class="outline">${t("استخراج متن محلی", "Extract text locally")}</button>
      <small>${t("متن استخراج‌شده در جست‌وجوی خصوصی فضای کار پیدا می‌شود.", "Extracted text becomes searchable in your private workspace.")}</small>
    </form>` : ""}
    ${ocrResult ? `<section class="stack" aria-live="polite">
      ${ocrResult.passages.map(({ label, text, confidence }) => `<p><bdi>${safe(label)} · ${confidence}%</bdi> <span dir="auto">${safe(text)}</span></p>`).join("") ||
        `<p>${t("متنی یافت نشد.", "No matching text.")}</p>`}
      ${ocrResult.truncated ? `<p>${t("بخشی از سند به دلیل محدودیت پردازش بررسی شد.", "Only part of the document was processed within the limits.")}</p>` : ""}
      ${ocrResult.passages.length ? button("document-ocr-download", t("دانلود متن استخراج‌شده", "Download extracted text"), "outline") : ""}
    </section>` : ""}
    ${documentPreview.image && session?.role === "creator"
      ? button("document-vision", t("پیش‌نمایش در بینایی جارویس", "Preview in JARVIS Vision")) : ""}
    <div class="controls">
      <label>${t("انتقال فایل به", "Move file to")} <select id="document-destination">
        ${memoryScope() ? `<option value="">${t("فایل‌های شخصی", "Personal files")}</option>` : ""}
        ${[...projectIds].filter(([,id]) => id !== memoryScope()).map(([name,id]) =>
          `<option value="${safe(id)}">${safe(name)}</option>`).join("")}</select></label>
      ${button("document-move", t("انتقال", "Move"), "outline", !projectIds.size)}
    </div>
    ${documentPreview.localAsset ? "" : `<div class="controls">
      <label class="field"><input id="document-question" maxlength="500" dir="auto" value="${safe(documentQuestion)}" aria-label="${t("پرسش دربارهٔ سند", "Document question")}" placeholder="${t("پرسش اختیاری دربارهٔ سند", "Optional document question")}"></label>
      <label>${t("مقایسه با", "Compare with")} <select id="document-compare">
        <option value="">${t("بدون سند دوم", "No second document")}</option>
        ${privateDocuments.filter((file) => file.id !== documentPreview.id).map((file) => `<option value="${safe(file.id)}" ${file.id === documentSecond ? "selected" : ""}>${safe(file.name)}</option>`).join("")}</select></label>
      ${button("document-analyze", t("یافتن بخش‌های مرتبط و آمار", "Find passages and statistics"))}
    </div>
    ${documentAnalysis ? documentFindings(documentAnalysis) : ""}
    ${documentFormats.write.length ? `<div class="controls">${documentFormats.write.map((format) =>
      `<a class="outline" href="/api/documents?id=${id}&amp;report=${format}&amp;lang=${lang}">${t("دریافت گزارش", "Download report")} ${format.toUpperCase()}</a>`).join("")}</div>` : ""}`}`;
}
function workspaceSearchPanel() {
  if (!session || review) return "";
  const names = {
    project: label("projects"), task: t("وظیفه", "Task"), note: label("memory"), file: label("files"),
    conversation: t("گفت‌وگو", "Conversation"), meeting: label("meetings"), research: label("research"),
  };
  return `<form id="workspace-search" class="controls" aria-busy="${Boolean(workspaceSearch?.busy)}">
    <label class="field"><input name="query" type="search" dir="auto" maxlength="120" required
      aria-label="${t("جست‌وجوی فضای کار", "Search workspace")}" placeholder="${t("جست‌وجوی فضای کار", "Search workspace")}" value="${safe(workspaceSearch?.query ?? "")}"></label>
    <button class="outline" type="submit">${t("جست‌وجو", "Search")}</button>
    ${workspaceSearch?.results ? button("workspace-search-clear", t("بستن نتایج", "Clear results"), "outline") : ""}
  </form>
  ${workspaceSearch?.results ? `<section aria-label="${t("نتایج فضای کار", "Workspace results")}">
    <p role="status">${workspaceSearch.results.length} ${t("نتیجه", "results")}</p>
    ${workspaceSearch.results.map((row, i) => `<div class="work-row"><bdi>${safe(names[row.kind])} · ${safe(row.title)}${row.project ? " · " + safe(row.project) : ""}</bdi>
      ${button("workspace-result-" + i, t("باز کردن", "Open"), "outline")}</div>`).join("")}</section>` : ""}
  ${workspaceSearch?.error ? `<p role="status">${safe(workspaceSearch.error)}</p>` : ""}`;
}
const personalSkillsUI = createPersonalSkillsUI({
  t, safe, button, api, current: () => !review && session,
  render: () => { if (page === "workspace" && tab === "skills") render(); },
  projects: () => [...projectIds].map(([name, id]) => [id, name]),
  errorText, authLost: () => returnToGate(),
});
function openAdaptiveRequest(message) {
  const project = chatScope();
  stopAudio();
  personalSkillsUI.prepare(message.trim().slice(0, 500), project);
  page = "workspace";
  tab = "skills";
  routeHistory();
  render();
  void personalSkillsUI.load();
  app.querySelector("#adaptive-request [name=request]")?.focus();
  if (!projectsLoaded) void updateProjects();
}
function space() {
  const add = tab === "projects" || tab === "memory";
  const editing = workspaceMemory() && visibleNotes().find((note) => note.id === editingNote);
  return (
    title(tab) +
    `<div class="orbit-workspace product-workspace">${review ? `<div class="seg">${["history", "projects", "memory", "files", "gallery"].map(k =>
      button("tab-" + k, label(k))).join("")}</div>` : ""}
 <div class="orbit-workspace-content">${tab === "skills" && session && !review ? personalSkillsUI.view() : `${projectTasks()}<section class="surface stack">
 <h2>${label(tab)}</h2><p class="sub">${privateProjects() ? t("پروژه‌های خصوصی در حساب شما ذخیره می‌شوند.", "Private projects stay in your account.") : workspaceMemory()
   ? t("تنها یادداشت‌هایی که خودتان ذخیره می‌کنید در حساب شما می‌مانند.", "Only notes you save explicitly stay in your account.")
   : workspaceDocuments()
     ? t("فایل خصوصی تا ۱ مگابایت. پردازش سند محلی است.", "Private file, up to 1 MiB. Document processing is local.")
     : t("محتوای محلی این نشست با خروج پاک می‌شود.", "Local session content clears on sign-out.")}</p>
 <div class="controls"><label class="field">${icon("search")}<input type="search" id="search" aria-label="${t("جست‌وجو", "Search")}" value="${safe(query)}" placeholder="${t("جست‌وجو", "Search")}"></label>
 <select id="project-filter" aria-label="${t("پروژهٔ انتخابی", "Active project")}"><option value="">${t("همهٔ پروژه‌ها", "All projects")}</option>${projects.map((n) => `<option ${n === activeProject ? "selected" : ""}>${safe(n)}</option>`).join("")}</select></div>
 ${add ? `<div class="controls"><label class="field"><input id="item-name" dir="auto" maxlength="${privateProjects() ? 120 : 500}" value="${safe(editing?.text ?? "")}" placeholder="${tab === "projects" ? t("نام پروژه", "Project name") : t("یادداشت حافظه", "Memory note")}" aria-label="${label(tab)}"></label>${button("add-item", icon("layers") + (editing ? t("ذخیره", "Save") : t("افزودن", "Add")))}
 ${workspaceMemory() ? `<label>${t("نوع", "Type")} <select id="memory-kind">${Object.entries(memoryKinds()).filter(([kind]) => !["conversation", "organization"].includes(kind)).map(([kind, name]) => `<option value="${kind}" ${editing?.kind === kind ? "selected" : ""}>${name}</option>`).join("")}</select></label>
   <label><input id="memory-eligible" type="checkbox" ${editing?.contextAllowed ? "checked" : ""}> ${t("مجاز برای جست‌وجوی حافظه", "Allow relevant retrieval")}</label>` : ""}
 ${editing ? button("memory-cancel", t("انصراف", "Cancel"), "outline") : ""}
 ${workspaceMemory() ? `<a href="/api/${safe(memoryPath(memoryScope(), true))}" class="outline">${t("خروجی حافظه", "Export memory")}</a>
   ${loadedMemoryScope === memoryScope() ? `<label>${t("بازهٔ پیشنهاد حافظه", "Memory suggestion window")}
    <select id="memory-context-days"><option value="">${t("همهٔ زمان‌ها", "Any time")}</option>
     ${[30, 90, 365].map((days) => `<option value="${days}" ${memoryContextDays === days ? "selected" : ""}>${days} ${t("روز", "days")}</option>`).join("")}
    </select></label><small>${t("این بازه برای پیشنهاد یادداشت‌ها و پرسش‌های قبلی است. داده‌ای حذف نمی‌شود.", "Applies to suggested notes and previous questions. Your data is kept.")}</small>` : ""}
   <input type="file" id="memory-import-file" accept=".json,application/json" hidden>
   ${button("memory-import", t("وارد کردن حافظهٔ خصوصی", "Import private memory"), "outline")}
   ${visibleNotes().length ? button("memory-csv", t("دریافت جدول CSV", "Download CSV"), "outline") : ""}` : ""}</div>` : ""}
 ${workspaceDocuments() ? `${loadedDocumentScope !== memoryScope() || privateDocuments === null ? "" : `<input type="file" id="private-document" accept=".txt,.md,.csv,${documentFormats.read.map((kind) => kind === "jpeg" ? ".jpg,.jpeg" : "." + kind).join(",").replace(/^$/u, ".txt")}" hidden>
   ${button("document-upload", icon("attach") + t("ذخیرهٔ فایل خصوصی", "Save private file"))}`}
   ${documentPanel()}`
   : ["files", "gallery"].includes(tab) ? `<input type="file" id="workspace-file" multiple hidden ${tab === "gallery" ? 'accept="image/png,image/jpeg,image/webp"' : ""}>${button("pick-file", icon("attach") + t("انتخاب فایل محلی", "Choose local file"))}` : ""}
 <div id="results">${listItems()}</div></section>`}</div>
 <aside class="orbit-workspace-context"><section class="surface stack">${workspaceSearchPanel()}</section>
 ${remindersSection()}${workflowPanel()}</aside></div>`
  );
}
function workspaceConnector() {
  if (!session || review || !connectorState) return "";
  const connector = connectorState.connectors.find(({ id }) => id === "shadverse-workspace");
  if (!connector) return "";
  const granted = connector.status === "granted" && connector.expires > Date.now();
  return `<section class="surface stack" aria-busy="${connectorBusy}">
    <h2>${t("اتصال فضای کار شادوِرس", "SHADVERSE Workspace connector")}</h2>
    <p class="sub">${t("دسترسی محلی و فقط خواندنی به تعداد پروژه‌های حساب، به مدت ۱۵ دقیقه.", "Local, read-only access to your project count for 15 minutes.")}</p>
    <div class="controls">${granted
      ? button("connector-read", t("خواندن تعداد پروژه‌ها", "Read project count")) +
        button("connector-revoke", t("لغو دسترسی", "Revoke access"))
      : button("connector-grant", t("اجازهٔ خواندن تعداد پروژه‌ها", "Allow reading project count"))}</div>
    ${!granted || connectorState.projectCount === undefined ? "" : `<output>${t("تعداد پروژه‌ها", "Projects")} · <bdi>${safe(connectorState.projectCount)}</bdi></output>`}
    </section>`;
}
function mcpConnectorView() {
  const connector = connectorState?.connectors.find(({ id }) => id === "mcp");
  if (!session || review || !connector?.scopes?.includes("catalog:probe")) return "";
  const granted = connector.status === "granted" && connector.expires > Date.now();
  const health = {
    unchecked: t("بررسی‌نشده", "Unchecked"),
    reachable: t("در دسترس", "Reachable"),
    unavailable: t("در دسترس نیست", "Unavailable"),
  };
  return `<section class="surface stack" aria-busy="${connectorBusy}">
    <h2>${t("اتصال MCP محلی", "Local MCP connection")}</h2>
    <p class="sub">${t("مجوز ۱۵ دقیقه‌ای برای بررسی اتصال به پروفایل محلی تأییدشده.", "Allow a 15-minute connection check for the reviewed local profile.")}</p>
    <div class="controls">${granted
      ? button("mcp-probe", t("بررسی اتصال", "Check connection")) +
        button("mcp-revoke", t("لغو دسترسی", "Revoke access"))
      : button("mcp-grant", t("اجازهٔ بررسی اتصال", "Allow connection check"))}</div>
    ${granted ? `<output>${health[connector.health]}</output>` : ""}</section>`;
}
function voiceDiagnostics() {
  if (!session?.chatAvailable || !voiceTiming) return "";
  const labels = {
    speechEndMs: t("تشخیص پایان گفتار", "Recognizer detected speech end"),
    transcriptionMs: t("پایان بازشناسی", "Recognition complete"),
    finalizationMs: t("تشخیص پایان تا متن نهایی", "Detected end to final transcript"),
    firstTextMs: t("نخستین متن مدل", "First model text received"),
    firstPlaybackMs: t("متن نهایی تا رویداد شروع پخش", "Final transcript to playback start event"),
    interruptMs: t("اجرای توقف پخش در مرورگر", "Browser playback cancel call"),
    totalMs: t("کل نوبت", "Total turn"),
  };
  return `<section class="surface stack"><h2>${t("زمان‌سنجی آخرین نوبت صوتی", "Last voice turn timings")}</h2>
    <p class="sub">${t("زمان‌های رویداد مرورگر، بر حسب میلی‌ثانیه.", "Browser event timings in milliseconds.")}</p>
    <dl>${Object.entries(labels).map(([key, label]) =>
      `<dt>${label}</dt><dd data-voice-metric="${key}">${voiceTiming[key] ?? "—"}</dd>`).join("")}</dl></section>`;
}
function monitor() {
  const cards = [
    [t("پردازش تصویر", "Renderer"), lastPortrait?.renderer ?? "—"],
    [t("ذرات رسم‌شده", "Drawn particles"), lastPortrait?.points ?? "—"],
    [
      t("میکروفون مرورگر", "Microphone API"),
      navigator.mediaDevices?.getUserMedia
        ? t("در دسترس", "Available")
        : t("در دسترس نیست", "Unavailable"),
    ],
  ];
  return (
    title("monitor") +
    `<section class="surface settings-surface"><h2>${t("تنظیمات نمایش و دسترسی", "Display and accessibility")}</h2>
    <div class="controls">${language()} <p class="sub">${matchMedia("(prefers-reduced-motion: reduce)").matches
      ? t("کاهش حرکت دستگاه فعال است.", "Device reduced motion is enabled.")
      : t("حرکت از تنظیمات دسترس‌پذیری دستگاه پیروی می‌کند.", "Motion follows device accessibility settings.")}</p></div></section>` +
    `<section class="surface stack"><h2>${t("زمان هر فریم مرورگر", "Browser frame interval")}</h2><p class="sub">${t("اندازه‌گیری زنده در همین زبانه", "Live measurements from this tab")}</p>
 <div class="instrument" id="scope"><div class="split"><output dir="auto">—</output><button class="outline" type="button" aria-pressed="false">${t("مکث", "Pause")}</button></div><canvas tabindex="0" aria-label="${t("نمودار زمان فریم؛ برای مرور از کلیدهای جهت استفاده کنید.", "Frame interval chart. Inspect with arrow keys.")}"></canvas><dl class="trace-stats"><div><dt>${t("میانه", "Median")}</dt><dd data-stat="median">—</dd></div><div><dt>${t("بیشینه", "Peak")}</dt><dd data-stat="peak">—</dd></div><div><dt>${t("بازهٔ ثبت", "Window")}</dt><dd data-stat="window">—</dd></div></dl><p class="trace-detail"></p></div>
 <div class="readouts">${cards.map(([k, v]) => `<div><span>${k}</span><bdi>${safe(v)}</bdi></div>`).join("")}</div></section>` + voiceDiagnostics() + workspaceConnector() + mcpConnectorView() + deviceUI.view()
  );
}
function plans() {
  const current = session?.entitlement ?? session?.membership;
  const redeem = session?.role === "member" ? `<form id="plan-redeem" class="surface stack">
    <label>${t("کد فعال‌سازی طرح آزمایشی", "Test plan activation code")}
      <input name="code" type="password" dir="ltr" required minlength="43" maxlength="43" autocomplete="off"></label>
    <button type="submit" class="outline">${t("فعال‌سازی طرح", "Activate plan")}</button></form>` : "";
  if (current) {
    const labels = { free: "Free", pro: "Pro", ultra: "Ultra" };
    const term = current.term === "monthly" ? t("ماهانه", "Monthly") : current.term === "annual" ? t("سالانه", "Annual") : t("بدون دوره", "No term");
    const expiry = current.expires ? new Date(current.expires).toLocaleDateString(lang, { timeZone: "UTC" }) : "—";
    return title("plans") + redeem + `<div class="surface stack">
      <h2><bdi>${labels[current.plan]}</bdi></h2>
      ${current.status === "expired" ? `<p>${t("دوره پایان یافته و محدودیت‌های طرح رایگان اعمال می‌شود.", "The term expired. Free limits now apply.")}</p>` : ""}
      <p class="sub">${term} · ${t("پایان دوره", "Expiration")} <bdi>${safe(expiry)}</bdi></p>
      <p class="sub">${t("سقف پروژه‌ها", "Project limit")} <bdi>${current.limits.projects}</bdi> ·
      ${t("سقف یادداشت‌ها", "Note limit")} <bdi>${current.limits.notes}</bdi> ·
      ${t("سقف فضای فایل‌ها", "File storage limit")} <bdi>${current.limits.storageBytes / 1048576} MiB</bdi></p>
      <p class="sub">${t("مدل‌های مجاز این پلن", "Models allowed by this plan")} · <bdi>${current.intelligence?.models.length ?? 0}</bdi>
      · ${t("سقف مصرف روزانه", "Daily token limit")} <bdi>${current.intelligence?.dailyTokenLimit ?? 0}</bdi></p>
      ${current.intelligence?.models?.length ? `<ul>${current.intelligence.models.map((route) =>
        `<li><bdi>${safe(route.model)} · ${safe(route.provider)}</bdi></li>`).join("")}</ul>` : ""}
      <p class="sub">${t("برای تمدید، کد جدید طرح بگیرید. خرید آنلاین غیرفعال است.", "Request a new plan code to renew. Online purchasing is disabled.")}</p>
      </div>` + guideUI.planComparison();
  }
  return title("plans") + redeem + `<div class="controls"><div class="seg">
    ${button("month", t("ماهانه", "Monthly"), period === "month" ? "on" : "")}
    ${button("year", t("سالانه", "Annual"), period === "year" ? "on" : "")}</div>
    <p class="sub">${period === "month"
      ? t("دورهٔ ماهانه با تنظیم اپراتور", "Monthly term by operator assignment")
      : t("دورهٔ سالانه با تنظیم اپراتور", "Annual term by operator assignment")}</p></div>` + guideUI.planComparison();
}
function studio() {
  const data = studioState;
  const formats = data?.registry.capabilities.find(({ id }) => id === "document.report")?.formats ?? [];
  const labels = {
    "image.generate": t("تصویر", "Image"), "video.generate": t("ویدئو", "Video"),
    "audio.generate": t("صدا", "Audio"), "music.generate": t("موسیقی", "Music"),
  };
  const providers = data?.registry.providers.filter(({ input }) => input === "prompt") ?? [];
  const edits = data?.registry.providers.filter(({ input }) => input === "asset") ?? [];
  const selected = providers.find(({ revision }) => revision === studioProviderKey) ?? providers[0];
  const status = {
    queued: t("در صف", "Queued"), running: t("در حال تولید", "Generating"),
    completed: t("آمادهٔ دانلود", "Ready to download"), failed: t("ناموفق", "Failed"),
    canceled: t("لغوشده", "Canceled"),
  };
  const jobs = (data?.jobs ?? []).filter(({ state }) => !studioAssetsOnly || state === "completed");
  return title("studio") + `<div class="dna-studio-workbench">
    <section class="surface stack dna-studio-routes">
    <h2>${t("دسترسی به تولید خلاق", "Creative generation access")}</h2>
    ${button("studio-refresh", t("به‌روزرسانی", "Refresh"), "outline", Boolean(studioPending))}
    ${data ? `<details><summary>${t("دسترسی تصویر، ویدئو، صدا و موسیقی", "Image, video, audio and music availability")}</summary>
      <ul>${Object.entries(labels).map(([capability, label]) => `<li>${label} · ${providers.some((p) => p.capability === capability)
      ? t("مسیر مصوب دارد", "Approved route available") : t("ارائه‌دهندهٔ مصوب ندارد", "No approved provider")}</li>`).join("")}</ul></details>` : ""}
    </section><section class="surface stack dna-studio-editor">
    <h2>${t("آماده‌سازی و ویرایش", "Preparation and editing")}</h2>
    ${edits.map(({ capability, formats }) => {
      const image = capability === "image.edit", video = capability === "video.edit";
      const pattern = image ? /[.](png|jpe?g|webp)$/iu : video ? /[.](mp4|webm)$/iu : /[.](wav|opus|mp3)$/iu;
      const assets = data.sources.filter(({ name }) => pattern.test(name));
      if (!assets.length) return "";
      const choices = assets.map(({ id, name }) => `<option value="${safe(id)}">${safe(name)}</option>`).join("");
      return `<details><summary>${image ? t("ویرایش تصویر", "Edit image") : video ? t("ویرایش ویدئو", "Edit video") : t("ویرایش صدا", "Edit audio")}</summary>
        <form class="controls" data-media-edit="${capability}">
        <label>${t("منبع خصوصی", "Private source")} <select name="source" required>${choices}</select></label>
        <label>${t("قالب خروجی", "Output format")} <select name="format">${formats.map((format) => `<option>${format}</option>`).join("")}</select></label>
        ${image ? `<label>${t("عرض", "Width")} <input name="width" type="number" value="320" min="2" max="640" step="2" required></label>
          <label>${t("ارتفاع", "Height")} <input name="height" type="number" value="240" min="2" max="640" step="2" required></label>
          <label><input type="checkbox" name="crop"> ${t("برش از مرکز", "Center crop")}</label>`
          : `<label>${t("شروع به ثانیه", "Start in seconds")} <input name="start" type="number" value="0" min="0" max="600" step="0.25" required></label>
          <label>${t("مدت به ثانیه", "Duration in seconds")} <input name="duration" type="number" value="3" min="0.25" max="${video ? 12 : 20}" step="0.25" required></label>
          ${video ? `<label>${t("ویدئوی دوم همان پروژه", "Second clip in the same project")} <select name="secondSource"><option value="">${t("بدون ترکیب", "No composition")}</option>${choices}</select></label>
            ${data.registry.localCaptions ? `<label>${t("زیرنویس ثابت", "Burned-in caption")} <input name="caption" dir="auto" maxlength="120"></label>
            <label>${t("آغاز زیرنویس در خروجی", "Caption start within output")} <input name="captionFrom" type="number" min="0" max="12" step="0.1"></label>
            <label>${t("پایان زیرنویس در خروجی", "Caption end within output")} <input name="captionUntil" type="number" min="0" max="12" step="0.1"></label>` : ""}`
          : `<label>${t("ضریب بلندی", "Volume multiplier")} <input name="gain" type="number" value="1" min="0" max="2" step="0.1" required></label>`}`}
        <button type="submit" class="primary">${t("پردازش محلی", "Process locally")}</button></form></details>`;
    }).join("")}
    ${selected ? `<form id="studio-media" class="stack">
      <label>${t("مسیر تولید", "Generation route")} <select id="studio-provider">
        ${providers.map((p) => `<option value="${safe(p.revision)}"${p === selected ? " selected" : ""}>${labels[p.capability]} · ${safe(p.id)} · ${safe(p.model)}</option>`).join("")}
      </select></label>
      <label>${t("درخواست تولید", "Generation prompt")} <textarea name="prompt" dir="auto" maxlength="2000" required>${safe(studioRequest?.payload.prompt ?? "")}</textarea></label>
      <label>${t("قالب", "Format")} <select name="format">${selected.formats.map((format) => `<option>${safe(format)}</option>`).join("")}</select></label>
      <p class="sub"><bdi>${safe(selected.licensing)}</bdi> · ${t("هزینهٔ خارجی صفر", "Zero external cost")}
      · ${t("سهمیهٔ مسیر", "Route quota")} <bdi>${data.quota.byAdapter?.find(({ adapter }) => adapter === selected.revision)?.attempts ?? 0} / ${selected.dailyAttempts}</bdi></p>
      <button type="submit" class="primary">${t("ثبت کار تولید", "Submit generation job")}</button>
    </form>` : ""}
    ${formats.length && data.sources.length ? `<form id="studio-create" class="controls">
      <label>${t("سند منبع", "Source document")} <select name="source">${data.sources.map((file) =>
        `<option value="${safe(file.id)}">${safe(file.name)}</option>`).join("")}</select></label>
      <label>${t("قالب", "Format")} <select name="format">${formats.map((format) =>
        `<option>${safe(format)}</option>`).join("")}</select></label>
      <button type="submit" class="primary">${t("ساخت گزارش", "Generate report")}</button>
    </form>` : data ? `<p class="sub">${formats.length
      ? t("ابتدا سندی در فضای کار ذخیره کنید.", "Save a document in Workspace first.")
      : t("گزارش‌ساز محلی پیکربندی نشده است.", "The local report worker is unavailable.")}</p>` : ""}
    </section><section class="surface stack dna-studio-queue">
    <h2>${t("کارها و خروجی‌ها", "Jobs and outputs")}</h2>
    ${data ? `<p class="sub">${t("تلاش‌های امروز", "Attempts today")} <bdi>${data.quota.used} / ${data.quota.dailyAttempts}</bdi></p>` : ""}
    ${data ? `<label>${t("نمای استودیو", "Studio view")} <select id="studio-job-view">
      <option value="jobs">${t("همهٔ کارها", "All jobs")}</option>
      <option value="assets" ${studioAssetsOnly ? "selected" : ""}>${t("خروجی‌های آماده", "Completed assets")}</option>
      </select></label>` : ""}
    ${studioAssetsOnly && !jobs.length ? `<p>${t("خروجی آماده‌ای وجود ندارد.", "No completed assets.")}</p>` : ""}
    ${jobs.map((job) => `<div class="work-row"><bdi>${safe(job.format)} · ${status[job.state]}</bdi>
      ${job.model ? `<bdi>${safe(job.provider)} · ${safe(job.model)}</bdi>` : ""}
      ${job.state === "running" && Number.isFinite(job.processedSeconds) ? `<bdi>${job.processedSeconds.toFixed(1)} ${t("ثانیه پردازش شد", "seconds processed")}</bdi>` : ""}
      ${job.sourceName ? `<bdi>${safe(job.sourceName)}</bdi>` : ""}
      ${job.prompt ? `<p dir="auto">${safe(job.prompt)}</p>` : ""}
      ${job.error ? `<p>${safe(errorText(job.error))}</p>` : ""}
      ${job.state === "completed" ? `<a class="outline" href="/api/studio?artifact=${encodeURIComponent(job.id)}">${t("دانلود", "Download")}</a>` : ""}
      ${["queued", "running"].includes(job.state)
        ? button("studio-cancel-" + job.id, t("لغو", "Cancel"))
        : button("studio-delete-" + job.id, t("حذف", "Delete"))}
      ${job.state === "failed" && job.attempts < 2 ? button("studio-retry-" + job.id, t("تلاش دوباره", "Retry")) : ""}
      </div>`).join("")}</section></div>`;
}
function scheduleStudioPoll() {
  clearTimeout(studioPoll);
  if (page !== "studio" || !studioState?.jobs.some(({ state }) => ["queued", "running"].includes(state))) return;
  studioPoll = setTimeout(() => {
    if (page !== "studio") return;
    if (document.hidden || document.activeElement?.closest("#studio-create,#studio-media,[data-media-edit]")) scheduleStudioPoll();
    else void updateStudio();
  }, 1500);
}
async function updateStudio(body) {
  if (studioPending) return;
  const requester = session;
  const current = {};
  studioPending = current;
  try {
    const view = await api("studio", body);
    if (session !== requester || page !== "studio") return;
    studioState = view;
    if (body?.operation === "create") studioRequest = null;
  } catch (error) {
    if (session !== requester || page !== "studio") return;
    if (error.message === "auth") returnToGate();
    else feedback = errorText(error.message);
  } finally {
    if (studioPending === current) studioPending = null;
    if (session === requester && page === "studio") {
      render();
      scheduleStudioPoll();
    }
  }
}
function adminSkills() {
  if (!session?.skillsAdmin) return "";
  const states = {
    disabled: t("غیرفعال", "Disabled"),
    restricted: t("محدود", "Restricted"),
    incompatible: t("ناسازگار", "Incompatible"),
    requirements_missing: t("نیازمندی‌ها فراهم نیست", "Requirements unmet"),
    eligible: t("سازگار طبق گزارش OpenClaw", "Eligible in OpenClaw report"),
  };
  return `<h2>${t("مهارت‌های OpenClaw", "OpenClaw skills")}</h2>
    ${button("skills-load", t("خواندن فهرست مهارت‌ها", "Read skill inventory"))}
    ${skillInventory === null ? "" : !skillInventory.available
      ? `<p class="sub">${t("پروفایل فهرست مهارت‌ها فعال نیست.", "The skill inventory profile is unavailable.")}</p>`
      : skillInventory.skills.map((skill) => `<div class="auditrow split">
        <bdi>${safe(skill.name)}${skill.version ? " · " + safe(skill.version) : ""}</bdi>
        <span>${states[skill.status]}</span>
        ${skill.digest && skill.status === "eligible" ? button("skill-review-" + safe(skill.id), t("بازبینی نسخهٔ پین‌شده", "Review pinned revision")) : ""}</div>`).join("")}
    ${(skillReviews?.reviews ?? []).map((item) => `<div class="auditrow split"><bdi>${safe(item.skill)} · ${safe(item.version)}</bdi>
      <span>${item.revoked ? t("بازبینی لغو شد", "Review revoked") : t("بازبینی ثبت شد؛ اجرا غیرفعال است", "Review recorded; execution disabled")}</span>
      ${item.revoked ? "" : button("skill-revoke-" + safe(item.skill), t("لغو بازبینی", "Revoke review"))}</div>`).join("")}`;
}
function guardianControls() {
  if (!guardianState || !session?.sessionAdmin) return "";
  const featureLabels = {
    inference: t("همهٔ استنتاج‌ها", "All inference"),
    voice: t("گفت‌وگوی صوتی", "Voice interaction"),
    vision: t("بینایی", "Vision"),
    research: t("پژوهش", "Research"),
    device_actions: t("اقدام دستگاه", "Device actions"),
    meeting_audio: t("ضبط جلسات", "Meeting recording"),
    studio: t("استودیو", "Studio"),
    skill_review: t("بازبینی مهارت اجرایی", "Executable skill review"),
  };
  const actions = {
    pause: t("توقف", "Pause"), resume: t("ازسرگیری", "Resume"),
    suspend: t("تعلیق حساب", "Suspend account"), restore: t("بازیابی حساب", "Restore account"), revoke: t("ابطال حساب", "Revoke account"),
  };
  return `<h2>${t("کنترل اضطراری", "Emergency controls")}</h2>
    ${button("guardian-pause-all", t("توقف اضطراری همهٔ عملیات تحت نگهبان", "Emergency pause all guarded operations"),
      "outline", guardianState.features.every(({ paused }) => paused))}
    ${guardianState.features.map(({ id, paused }) => `<div class="auditrow split">
      <span>${featureLabels[id]} · ${paused ? t("متوقف", "Paused") : t("مجاز", "Allowed")}</span>
      ${button("guardian-" + (paused ? "resume-" : "pause-") + id, actions[paused ? "resume" : "pause"])}</div>`).join("")}
    ${guardianState.audit.map(({ operation, target, time }) => `<div class="auditrow split">
      <span>${actions[operation]}</span><bdi>${safe(featureLabels[target] ?? target)}</bdi>
      <bdi>${safe(new Date(time).toLocaleString(lang))}</bdi></div>`).join("")}`;
}
function adminOperations() {
  if (!session?.sessionAdmin || !registration) return "";
  const date = (time) => safe(new Date(time).toLocaleString(lang));
  return `<section id="admin-codes" class="surface stack"><h2>${t("کدهای ثبت‌نام", "Registration codes")}</h2>
  <p class="sub">${t("کدها یک‌بارمصرف و تا ۲۴ ساعت معتبرند. کد تازه را خصوصی تحویل دهید.",
  "Codes are single-use and expire after 24 hours. Deliver each new code privately.")}</p>
  ${button("registration-issue", t("ایجاد کد ثبت‌نام", "Create registration code"))}
  ${issuedInvite ? `<label>${t("کد جدید", "New code")} <input dir="ltr" readonly value="${safe(issuedInvite)}"></label>
    ${button("registration-hide", t("پنهان کردن کد", "Hide code"))}` : ""}
  ${registration.active.map(({ ref, expires }) => `<div class="auditrow split"><bdi>${safe(ref.slice(0, 8))}</bdi>
    <span>${date(expires)}</span>${button("registration-revoke-" + safe(ref), t("لغو کد", "Revoke code"))}</div>`).join("")}
  ${(registration.redemptions ?? []).map(({ account, ref, recorded }) => `<p><bdi>${safe(account)} · ${safe(ref.slice(0, 8))}</bdi>
    · ${t("مصرف کد ثبت‌نام", "Registration code redeemed")} · ${date(recorded)}</p>`).join("")}
  ${registration.activity.length ? `<h3>${t("رویدادهای ثبت‌نام", "Registration activity")}</h3>
    ${registration.activity.map(({ actor, operation, recorded }) => `<p><bdi>${safe(actor)}</bdi> ·
      ${operation === "issue" ? t("صدور", "Issued") : t("لغو", "Revoked")} · ${date(recorded)}</p>`).join("")}` : ""}
  </section>${adminHealth ? `<section id="admin-health" class="surface stack"><h2>${t("سلامت سرویس", "Service health")}</h2>
    <p>${t("کامیت ساخت", "Build commit")} <bdi>${safe(adminHealth.sourceCommit ?? "—")}</bdi></p>
    <p>${t("نسخه / کانال / شِمای داده", "Version / channel / DB schema")} ·
      <bdi>${safe(adminHealth.version ?? "—")} / ${safe(adminHealth.channel ?? "—")} / ${adminHealth.schema}</bdi></p>
    <p>Node <bdi>${safe(adminHealth.node)}</bdi> · Guide <bdi>${safe(adminHealth.guideVersion)}</bdi></p>
    <p>${t("وضعیت پشتیبان مستقل و به‌روزرسانی در انتظار ناموجود است.", "Independent backup and pending update status are unavailable.")}</p>
    <p>${t("زمان کارکرد", "Uptime")} <bdi>${adminHealth.uptimeSeconds} s</bdi> ·
      ${t("حافظهٔ فرایند", "Process RSS")} <bdi>${Math.round(adminHealth.rssBytes / 1048576)} MiB</bdi></p>
    <p>${t("مسیر فارسی", "Persian route")} · ${{
      closed: t("هیچ مسیر مصوبی فعال نیست", "No approved route is active"),
      paused: t("متوقف توسط نگهبان", "Paused by Guardian"),
      legacy: t("اتصال قدیمی بدون سیاست مدل مدیریت‌شده", "Legacy bridge without managed model policy"),
      configured: t("پیکربندی شده؛ پذیرش زنده در انتظار", "Configured, live acceptance pending"),
    }[adminHealth.inference]}</p>
    <p>${t("پردازشگر سند", "Document worker")} · ${adminHealth.documentWorker ? t("بارگذاری شده", "Loaded") : t("در دسترس نیست", "Unavailable")}</p>
    <p>${t("اعتبارسنج صوت", "Audio validator")} · ${adminHealth.audioValidator ? t("بارگذاری شده", "Loaded") : t("در دسترس نیست", "Unavailable")}</p>
  </section>` : ""}`;
}
function adminOverview() {
  if (!commandCenter) return "";
  const { report, plans } = commandCenter;
  const summaries = [
    [t("کل حساب‌ها", "Total accounts"), report.accounts.total],
    [t("فعال / معلق / باطل", "Active / suspended / revoked"), [report.accounts.active, report.accounts.suspended, report.accounts.revoked].join(" / ")],
    [t("ثبت‌نام‌های ثبت‌شده", "Recorded registrations"), report.accounts.knownRegistrations],
    [t("تاریخ ثبت‌نام ناموجود", "Unknown registration dates"), report.accounts.unknownRegistrationDates],
    [t("کدهای طرح مصرف‌شده", "Plan codes redeemed"), report.accounts.redeemed],
    [t("عضویت‌های رو به انقضا / منقضی", "Expiring / expired memberships"), [report.accounts.expiring, report.accounts.expired].join(" / ")],
    [t("پروژه‌ها / اسناد / جلسات", "Projects / documents / meetings"),
      [report.workspace.projects, report.workspace.documents, report.workspace.meetings].join(" / ")],
    [t("فضای سند / ضبط (بایت)", "Document / recording storage (bytes)"), [report.workspace.documentBytes, report.workspace.recordingBytes].join(" / ")],
    [t("پژوهش / استودیو امروز", "Research / Studio attempts today"), [report.workspace.researchAttempts, report.workspace.studioAttempts].join(" / ")],
    [t("گردش‌کارهای دارای خطا", "Workflows with failures"), report.workspace.workflowsWithFailures],
  ];
  return `<section id="admin-overview" class="surface stack"><h2>${t("نمای کلی", "Overview")}</h2>
    <p>${t("داده‌های اندازه‌گیری‌شدهٔ همین محیط. طرح‌ها در حالت آزمایشی‌اند.", "Measured data from this instance. Plans are in test mode.")}</p>
    <dl class="nexus-stats">${summaries.map(([label,value], index) => `<div class="surface nexus-stat">
      <dt class="nexus-stat-head">${label}<span aria-hidden="true">${icon(["user", "shield", "key", "clock", "plan", "clock", "folder", "file", "search", "wave"][index])}</span></dt>
      <dd><bdi>${safe(String(value))}</bdi></dd></div>`).join("")}</dl>
    <p>${t("هزینهٔ واقعی ارائه‌دهنده و درآمد ناموجودند.", "Actual provider spend and revenue are unavailable.")}</p></section>
    <section id="admin-plans" class="surface stack"><h2>${t("طرح‌های اشتراک", "Subscription plans")}</h2>
      <div class="product-plan-grid">${Object.entries(plans).map(([id, limits]) => `<article class="product-plan">
        <h3 dir="ltr">${safe(id.toUpperCase())}</h3>
        <dl>
          <div><dt>${t("حساب‌های تخصیص‌یافته", "Assigned accounts")}</dt><dd>${report.accounts.byPlan.find(({ plan }) => plan === id)?.count ?? 0}</dd></div>
          <div><dt>${t("فعال ماهانه", "Active monthly")}</dt><dd>${report.accounts.activeTerms.find(({ plan, term }) => plan === id && term === "monthly")?.count ?? 0}</dd></div>
          <div><dt>${t("فعال سالانه", "Active annual")}</dt><dd>${report.accounts.activeTerms.find(({ plan, term }) => plan === id && term === "annual")?.count ?? 0}</dd></div>
          <div><dt>${t("پروژه / یادداشت / فایل", "Projects / notes / files")}</dt><dd><bdi>${limits.projects} / ${limits.notes} / ${limits.files}</bdi></dd></div>
          <div><dt>${t("فضای ذخیره‌سازی", "Storage")}</dt><dd><bdi>${limits.storageBytes / 1048576} MiB</bdi></dd></div>
        </dl><p>${limits.meetings ? t("جلسات و پیگیری", "Meetings and follow-ups") : t("فضای کار پایه", "Basic workspace")}</p>
      </article>`).join("")}</div>
      <p>${t("مشتریان تجاری به سرویس مستقل و مسیر مدل تأییدشده نیاز دارند. پرداخت بسته است.", "Commercial customers require isolated runtimes and approved model routes. Payments are closed.")}</p>
    </section>`;
}
function adminCodes() {
  if (!commandCenter) return "";
  return `<section id="admin-activation" class="surface stack"><h2>${t("فعال‌سازی طرح", "Plan activation")}</h2>
    <p>${t("صدور مجدد، کد استفاده‌نشدهٔ قبلی همان حساب را باطل می‌کند.", "Reissue invalidates the account’s previous unused code.")}</p>
    <form id="admin-plan-issue" class="controls">
      <label>${t("نام حساب عضو", "Member account")} <input name="account" maxlength="48" dir="ltr" required></label>
      <label>${t("طرح", "Plan")} <select name="plan"><option value="free">Free</option><option value="pro">Pro</option><option value="ultra">Ultra</option></select></label>
      <label>${t("دوره", "Term")} <select name="term"><option value="monthly">${t("ماهانه","Monthly")}</option><option value="annual">${t("سالانه","Annual")}</option></select></label>
      <label>${t("تاریخ پایان (UTC)", "End date (UTC)")} <input name="date" type="date" required></label>
      <button type="submit" class="outline">${t("صدور کد طرح", "Issue plan code")}</button>
    </form>
    ${commandCenter.planCodes.map((row) => `<div class="auditrow split"><bdi>${safe(row.account)} · ${safe(row.plan)} · ${safe(row.ref.slice(0, 8))}</bdi>
      <bdi>${safe(new Date(row.ends).toISOString().slice(0, 10))}</bdi>
      <span>${row.redeemed ? t("مصرف شده", "Redeemed") : row.revoked ? t("باطل", "Revoked") : row.expires <= Date.now() ? t("منقضی", "Expired") : t("آماده", "Issued")}</span>
      ${!row.redeemed && !row.revoked && row.expires > Date.now() ? button("plan-revoke-" + row.ref, t("ابطال کد طرح", "Revoke plan code")) : ""}</div>`).join("")}
    </section>`;
}
async function loadCommandCenter(query = accountQuery, after = accountAfter) {
  const requester = session;
  const suffix = new URLSearchParams({ q: query, after });
  const result = await api("admin?" + suffix);
  if (page !== "admin" || session !== requester) return;
  accountQuery = query;
  accountAfter = after;
  users = result.users;
  commandCenter = result;
  registration = result.registration;
  adminHealth = result.health;
  revocations = result.revocations;
}
async function refreshAdmin(query, after, command) {
  const requester = session;
  try {
    if (command) {
      issuedInvite = "";
      const result = await api("admin", command);
      if (page !== "admin" || session !== requester) return;
      issuedInvite = result.code ?? "";
      feedback = issuedInvite ? t("کد تازه در بخش کدها نمایش داده شد.", "The new code is shown in Codes.") : "";
    }
    await loadCommandCenter(query, after);
  } catch (error) {
    if (page !== "admin" || session !== requester) return;
    if (error.message === "auth") return returnToGate();
    feedback = errorText(error.message);
  }
  if (page === "admin" && session === requester) render();
}
const changeAdmin = (command) => refreshAdmin(accountQuery, accountAfter, command);
function reportPanel() {
  const snapshot = reportSnapshot;
  const data = snapshot?.data;
  const value = (number) => number == null ? "—" : safe(new Intl.NumberFormat(lang).format(number));
  const metric = (caption, number) => `<dt>${caption}</dt><dd><bdi>${value(number)}</bdi></dd>`;
  const mib = (bytes) => bytes == null ? null : Math.round(bytes / 1048576);
  const qs = new URLSearchParams(snapshot?.params);
  const period = qs.get("period") ?? "week";
  const choices = [["day", t("روزانه", "Daily")], ["week", t("هفتگی", "Weekly")],
    ["month", t("۳۰ روز اخیر", "Last 30 days")], ["custom", t("بازهٔ دلخواه", "Custom range")]];
  const filters = `<form id="admin-report-filter" class="controls">
    <label>${t("دورهٔ گزارش (UTC)", "Reporting period (UTC)")} <select name="period">
      ${choices.map(([id, caption]) => `<option value="${id}" ${id === period ? "selected" : ""}>${caption}</option>`).join("")}
    </select></label><div class="report-dates" ${period === "custom" ? "" : "hidden"}>
    <label>${t("از", "From")} <input name="from" type="date" value="${safe(qs.get("from") ?? "")}"></label>
    <label>${t("تا", "To")} <input name="to" type="date" value="${safe(qs.get("to") ?? "")}"></label></div>
    <button class="outline" type="submit" ${snapshot?.busy ? "disabled" : ""}>${t("نمایش گزارش", "Show report")}</button>
  </form>`;
  let detail = "";
  if (data) {
    const { accounts, period: dates, models, credits, financial, system, quota } = data;
    const max = Math.max(1, ...data.trend.flatMap(({ turns, attempts, simulatedAttempts }) => [turns, attempts ?? 0, simulatedAttempts ?? 0]));
    const evidence = {
      simulated: t("شبیه‌سازی", "Simulated"),
      local_unverified: t("محلی، بدون پذیرش زنده", "Local, live unverified"),
      unverified_runtime: t("اجرای ثبت‌شده، بدون پذیرش زنده", "Recorded runtime, live unverified"),
      legacy_unknown: t("سابقه با منشأ نامشخص", "Legacy, evidence unknown"),
    };
    const modelRows = models.map((m) => `<tr><th scope="row"><bdi>${safe(m.model)}</bdi>
      <small><bdi>${safe(m.route)} · ${safe(evidence[m.evidence] ?? m.evidence)}</bdi></small></th><td>${value(m.attempts)}</td>
      <td>${value(Math.round(100 * m.completed / m.attempts))}٪</td><td>${value(m.rejected + m.uncertain)}</td>
      <td>${value(m.pending)}</td><td>${value(m.tokens)} / ${value(m.receipts)}</td><td>${value(m.averageLatencyMs)}</td></tr>`).join("");
    qs.set("format", "csv");
    detail = `<div class="controls report-actions">
      <a class="outline" href="/api/admin/reports?${safe(qs.toString())}" download>CSV</a>
      ${button("admin-report-print", t("چاپ گزارش", "Print report"))}</div>
      <p><bdi>${dates.from} → ${dates.to} · UTC</bdi></p>
      <dl class="report-values">
        ${metric(t("ثبت‌نام", "Registrations"), accounts.registered)}
        ${metric(t("حساب‌های فعال در گفت‌وگو", "Accounts active in chat"), accounts.activeAccounts)}
        ${metric(t("رفت‌وبرگشت ثبت‌شده", "Recorded conversation turns"), accounts.turns)}
        ${metric(t("فعال‌سازی اشتراک", "Plan activations"), data.subscriptions.reduce((sum, plan) => sum + plan.redeemed, 0))}
      </dl>
      <h3>${t("روند روزانه", "Daily activity")}</h3>
      <div class="report-trend">
      ${data.trend.map(({ date, turns, attempts, simulatedAttempts }) => `<div><bdi>${date}</bdi>
        <label>${t("گفت‌وگو", "Turns")} · ${value(turns)} <progress value="${turns}" max="${max}"></progress></label>
        <label>${t("تلاش ثبت‌شدهٔ مدل", "Recorded model attempts")} · ${value(attempts)}
          ${attempts == null ? "" : `<progress value="${attempts}" max="${max}"></progress>`}</label>
        ${simulatedAttempts ? `<label>${t("تلاش شبیه‌سازی", "Simulated attempts")} · ${value(simulatedAttempts)}
          <progress value="${simulatedAttempts}" max="${max}"></progress></label>` : ""}</div>`).join("")}</div>
      <h3>${t("اشتراک و تمدید", "Plan activations and renewals")}</h3>
      <dl class="report-values">${data.subscriptions.map(({ plan, term, redeemed }) => metric(safe(plan + " / " + term), redeemed)).join("") ||
        metric(t("فعال‌سازی یا تمدید در بازه", "Activations or renewals in the period"), 0)}</dl>
      <h3>${t("عملکرد مدل‌ها", "Model performance")}</h3>
      <p class="sub">${t("مسیرهای استقرار و محلی در گزارش تفکیک شده‌اند. پذیرش زنده همچنان در انتظار است.",
        "Runtime and local evidence are listed separately. Live acceptance is pending.")}</p>
      ${modelRows ? `<div class="nexus-table-scroll"><table class="nexus-account-table"><thead><tr>${[
        t("مدل و مسیر", "Model and route"), t("تلاش", "Attempts"), t("موفقیت", "Success"), t("رد یا نامشخص", "Rejected or uncertain"),
        t("در جریان", "Pending"), t("توکن / رسید", "Tokens / receipts"), t("میانگین تأخیر (ms)", "Mean latency (ms)"),
      ].map((caption) => `<th scope="col">${caption}</th>`).join("")}</tr></thead><tbody>${modelRows}</tbody></table></div>` :
        `<p>${data.modelRecorded ? t("هیچ تلاشی در این بازه ثبت نشده است.", "No attempts were recorded for this period.")
          : t("حسابداری مدل هنوز در این نمونه راه‌اندازی نشده است.", "Model accounting is unconfigured on this instance.")}</p>`}
      <dl class="report-values">${metric(t("مصرف سهمیهٔ محلی / سقف امروز", "Local quota used / daily limit"),
        quota?.chargedTokens)}${metric(t("سقف توکن روز", "Daily token cap"), quota?.dailyTokens)}</dl>
      <h3>${t("مالی", "Financials")}</h3>
      <p class="sub">${t("دلار آمریکا بر حسب یک‌میلیونیم. تسویهٔ واقعی متصل نیست. پرداخت و استنتاج پولی غیرفعال‌اند.",
        "Amounts use USD micros. No settlement source is connected. Payments and paid inference are disabled.")}</p>
      <dl class="report-values">
        ${metric(t("درآمد واقعی", "Actual revenue"), financial.revenueMicros)}
        ${metric(t("هزینهٔ واقعی ارائه‌دهنده", "Actual provider expense"), financial.providerExpenseMicros)}
        ${metric(t("سود ناخالص واقعی", "Actual gross profit"), financial.grossProfitMicros)}
        ${metric(t("حاشیهٔ سود ناخالص واقعی (٪)", "Actual gross margin (%)"), financial.grossMarginPercent)}
        ${metric(t("ماندهٔ شبیه‌سازی‌شده", "Simulated credit balance"), credits.balanceMicros)}
        ${metric(t("اعتبار رزروشدهٔ شبیه‌سازی‌شده", "Simulated credit held"), credits.heldMicros)}
        ${metric(t("تأمین اعتبار شبیه‌سازی‌شده در بازه", "Simulated funding in period"), credits.fundingMicros)}
        ${metric(t("مصرف شبیه‌سازی‌شده در بازه", "Simulated usage in period"), credits.usageMicros)}
        ${metric(t("بازپرداخت شبیه‌سازی‌شده در بازه", "Simulated refunds in period"), credits.refundMicros)}
      </dl>
      <h3>${t("نمونهٔ فعلی سامانه", "Current system sample")}</h3>
      <dl class="report-values">
        ${metric(t("زمان CPU فرایند (ثانیه)", "Process CPU time (seconds)"), Math.round((system.cpu.user + system.cpu.system) / 1000) / 1000)}
        ${metric(t("حافظهٔ فرایند (MiB)", "Process memory (MiB)"), mib(system.rssBytes))}
        ${metric(t("فضای قابل‌استفاده (MiB)", "Available filesystem space (MiB)"), mib(system.disk?.availableBytes))}
        ${metric(t("زمان کار سرویس (ثانیه)", "Service uptime (seconds)"), system.uptimeSeconds)}
        <dt>${t("مسیر استنتاج", "Inference route")}</dt><dd><bdi>${safe(system.inference)}</bdi></dd>
      </dl>
      <h3>${t("رویدادهای نگهداری‌شدهٔ امنیت و ممیزی", "Retained security and audit events")}</h3>
      <dl class="report-values">${data.security.map(({ operation, count }) => metric(`<bdi>${safe(operation)}</bdi>`, count)).join("") ||
        metric(t("رویداد در نسخهٔ نگهداری‌شده", "Events in retained records"), 0)}</dl>`;
  }
  return `<section id="admin-reports" class="surface stack"><h2>${t("مرکز گزارش", "Reporting center")}</h2>
    ${filters}<p role="status">${snapshot?.busy ? t("در حال دریافت گزارش…", "Loading report…") : safe(snapshot?.error ?? "")}</p>${detail}</section>`;
}
function admin() {
  if (!review && !session?.sessionAdmin) return title("admin");
  const states = { active: t("فعال", "Active"), suspended: t("معلق", "Suspended"), revoked: t("باطل", "Revoked") };
  const accountDate = (value) => value ? safe(new Date(value).toLocaleDateString(lang)) : "—";
  const sections = [
    ["overview", t("نمای کلی", "Overview")], ["users", t("کاربران", "Users")],
    ["plans", t("اشتراک‌ها", "Subscriptions")], ["codes", t("کدها", "Codes")],
    ["models", t("مدل و مصرف", "Models and usage")], ["security", t("امنیت و مجوزها", "Security and permissions")],
    ["health", t("سلامت و نسخه", "Health and release")], ["audit", t("ممیزی", "Audit")],
    ["reports", t("مرکز گزارش", "Reporting center")],
  ];
  const sessionAudit = session?.sessionAdmin && revocations.length
    ? `<h2>${t("ابطال‌های اخیر", "Recent session revocations")}</h2>
      ${revocations.map((row) => `<div class="auditrow split"><bdi>${safe(row.member)}</bdi>
      <span>${row.count} · ${safe(new Date(row.recorded).toLocaleString(lang))}</span></div>`).join("")}`
    : "";
  const health = {
    unknown: t("بررسی‌نشده", "Unchecked"),
    healthy: t("سالم", "Healthy"),
    busy: t("در حال پاسخ", "Busy"),
    cooldown: t("وقفهٔ موقت", "Cooling down"),
    retryable: t("آمادهٔ بررسی دوباره", "Ready to retry"),
  };
  const providers = modelRegistry?.routes ? [...new Set(modelRegistry.routes.map(({ provider }) => provider))].map((provider) => {
    const routes = modelRegistry.routes.filter((route) => route.provider === provider && route.eligible);
    const paused = routes.length > 0 && routes.every((route) => route.paused);
    return `<div class="auditrow split"><bdi>${safe(provider)}</bdi>
      <span>${routes.length ? t("مسیرهای بررسی‌شده", "Reviewed routes") : t("مسیر مصوب ندارد", "No approved routes")}</span>
      ${routes.length ? button("provider-" + (paused ? "resume-" : "pause-") + provider,
        paused ? t("ازسرگیری ارائه‌دهنده", "Resume provider") : t("توقف ارائه‌دهنده", "Pause provider")) : ""}</div>`;
  }).join("") : "";
  const diagnosticMessages = {
    ready_for_live_review: t("درگاه احراز هویت و اعتبارسنجی شد؛ هیچ استنتاجی انجام نشد.", "Gateway authentication and validation passed. No inference ran."),
    responses_unavailable: t("مسیر پاسخ درگاه در دسترس نیست.", "The Gateway responses route is unavailable."),
    credential_rejected: t("درگاه اعتبار اتصال را نپذیرفت.", "Gateway authorization was rejected."),
    gateway_unreachable_or_invalid_response: t("درگاه در دسترس نیست یا پاسخ معتبر ندارد.", "Gateway unreachable or invalid response."),
  };
  const diagnostics = session?.modelAdmin ? `<h2>${t("بررسی اتصال مدل", "Model connection diagnostics")}</h2>
    ${button("model-probe", t("بررسی درگاه بدون استنتاج", "Check Gateway without inference"))}
    ${providerDiagnostic ? `<p role="status">${diagnosticMessages[providerDiagnostic] ??
      t("رفتار درگاه با سیاست اتصال خصوصی سازگار نبود.", "Gateway behavior failed the private connection check.")}</p>` : ""}` : "";
  const listedPrices = {
    listed_zero: t("قیمت اعلام‌شده: صفر", "Listed price: zero"),
    paid: t("قیمت اعلام‌شده: پولی", "Listed price: paid"),
    unknown: t("قیمت فعلی تأیید نشده", "Current listed price unknown"),
  };
  const models = !modelRegistry?.routes ? "" : `<h2>${t("مدیریت مدل‌ها", "Model management")}</h2>
    <p>${t("مسیرهای رایگان در اولویت‌اند. هزینهٔ ناشناخته مسدود است.", "Free routes have priority. Unknown-cost routes are blocked.")}</p>
    <p class="sub">${t("سهمیهٔ مصرف امروز", "Token budget used today")} <bdi>${modelRegistry.usage.chargedTokens} / ${modelRegistry.dailyTokens}</bdi></p>
    <p>${t("تلاش‌های مدل / ناموفق یا نامشخص", "Model attempts / failed or uncertain")} · <bdi>${modelRegistry.usage.attempts} / ${modelRegistry.usage.failedOrUncertain ?? 0}</bdi></p>
    <p class="sub">${t("توکن اندازه‌گیری‌شده", "Measured tokens")} <bdi>${modelRegistry.usage.attemptsWithReceipts ? modelRegistry.usage.measuredTokens : "—"}</bdi> ·
      ${t("تلاش بدون اندازه‌گیری", "Unmeasured attempts")} <bdi>${modelRegistry.usage.unmeasured}</bdi> ·
      ${t("هزینهٔ مسیرهای رایگان", "Free-route cost")} <bdi>${modelRegistry.dailySpendMicros}</bdi></p>
    ${paidModelPanel(modelRegistry.paid, modelRegistry.evidence)}
    ${modelRegistry.lastSelection ? `<p class="sub">${t("آخرین انتخاب", "Last selection")} · <bdi>${safe(modelRegistry.lastSelection.model)} · ${safe(modelRegistry.lastSelection.strategy)} · ${safe(modelRegistry.lastSelection.status)}</bdi></p>` : ""}
    ${providers}${modelRegistry.routes.map((route) => `<div class="auditrow split"><bdi>${safe(route.model)}</bdi>
      <span>${route.eligible ? (route.paused ? t("متوقف", "Paused") : health[route.health]) : t("در انتظار تأیید", "Approval pending")}</span>
      <bdi>${safe(route.allowedPlans.join(" / "))}</bdi>
      ${route.catalogPricing ? `<span>${listedPrices[route.catalogPricing]} · ${route.available
        ? t("در کاتالوگ OpenClaw", "In OpenClaw catalog") : t("در OpenClaw در دسترس نیست", "Unavailable in OpenClaw")}</span>` : ""}
      ${route.estimatedSpendMicros === 0 ? `<span>${t("هزینهٔ برآوردی مسیر: صفر", "Estimated route cost: zero")}</span>` : ""}
      ${route.requestsRemaining !== null ? `<span>${t("سهمیهٔ محلی باقی‌مانده", "Remaining local request quota")} · <bdi>${route.requestsRemaining}</bdi></span>` : ""}
      ${route.eligible ? button("model-" + (route.paused ? "resume-" : "pause-") + route.id, route.paused ? t("ازسرگیری", "Resume") : t("توقف", "Pause")) : ""}</div>`).join("")}`;
  return (
    `<div class="nexus-dashboard">${commandCenter ? `<aside class="nexus-rail product-admin-tools">
      <div role="group" aria-label="${t("بخش‌های مدیریت", "Administration sections")}">
      ${sections.map(([id, caption], i) => button("admin-section-" + id, icon(["core","user","plan","key","wave","shield","memory","clock","layers"][i]) + caption)).join("")}</div></aside>` : ""}
      <div class="nexus-content">${title("admin")}` +
    adminOverview() + `<section id="admin-users" class="surface stack"><h2>${t("کاربران", "Users")}</h2>
      ${users ? `<form id="admin-account-search" class="controls"><label>${t("جست‌وجوی حساب", "Search accounts")}
        <input type="search" name="query" maxlength="48" value="${safe(accountQuery)}"></label>
        <button type="submit" class="outline">${t("جست‌وجو", "Search")}</button></form>` : ""}
      <div class="nexus-table-scroll"><table class="nexus-account-table">
      <thead><tr><th scope="col">${t("حساب", "Account")}</th><th scope="col">${t("نقش و وضعیت", "Role and status")}</th>
      <th scope="col">${t("عضویت", "Membership")}</th><th scope="col">${t("عملیات", "Actions")}</th></tr></thead>
      <tbody>${(users ?? []).map((u) => `<tr class="auditrow"><th scope="row"><bdi>${safe(u.name)}</bdi></th>
        <td><span>${u.role === "creator" ? t("سازنده", "Creator") : t("عضو", "Member")} · ${states[u.state]}</span></td>
        <td><span>${t("ثبت‌نام", "Registered")} <bdi>${accountDate(u.created)}</bdi> ·
          ${t("نشست فعال", "Active sessions")} ${u.sessions} ·
          <bdi>${safe(u.plan ?? "—")}${u.expires ? " · " + accountDate(u.expires) : ""}</bdi></span></td>
        <td>${u.role === "member" && u.state !== "revoked" ? `<div class="controls">
          ${button("revoke-member-" + u.name, t("ابطال نشست‌ها", "Revoke sessions"))}
          ${button("guardian-" + (u.state === "suspended" ? "restore-" : "suspend-") + u.name,
            u.state === "suspended" ? t("رفع تعلیق", "Restore") : t("تعلیق حساب", "Suspend account"))}
          ${button("guardian-revoke-" + u.name, t("ابطال دائمی حساب", "Permanently revoke account"))}
          <form class="operator-recovery" method="post" action="/api/admin/recovery">
            <input type="hidden" name="csrf" value="${safe(session.csrf)}">
            <input type="hidden" name="account" value="${safe(u.name)}">
            <input type="hidden" name="verified" value="yes">
            <button class="outline" type="submit">${t("دریافت کد بازیابی", "Download recovery code")}</button>
          </form></div>` : ""}</td></tr>`).join("")}</tbody></table></div>
        ${commandCenter?.next ? button("admin-accounts-next", t("صفحهٔ بعد", "Next page"), "outline") : ""}
        ${accountAfter ? button("admin-accounts-first", t("صفحهٔ اول", "First page"), "outline") : ""}
    </section>` + adminCodes() + adminOperations() +
    `<section id="admin-models" class="surface stack">${diagnostics}${models || `<p>${t("هیچ مسیر مدل تأییدشده‌ای بارگذاری نشده است.", "No approved model route is loaded.")}</p>`}${nabegheSmokePanel(modelRegistry?.smoke)}${creatorPaidChatPanel(modelRegistry?.creatorPaidChat)}</section>
    <section id="admin-security" class="surface stack">${adminSkills()}${guardianControls()}</section>
    <section id="admin-audit" class="surface stack"><h2>${t("ممیزی و عملیات", "Audit and operations")}</h2>
      ${sessionAudit}${(commandCenter?.audit ?? []).map((row) => `<p><bdi>${safe(row.actor)} · ${safe(row.operation)}
        · ${safe(row.target ?? "—")} · ${accountDate(row.recorded)}</bdi></p>`).join("")}</section>` + deviceUI.admin() + bootstrapUI.view() + (commandCenter ? reportPanel() : "") + "</div></div>"
  );
}
function flagshipLink(action, glyph, text, selected = false) {
  return `<button type="button" class="xvi-crystal xvi-link" data-action="${action}"${selected ? ' aria-current="page"' : ""}>
    ${crystalIcon(glyph)}<span>${text}</span>
  </button>`;
}
const flagshipCreator = () => !review && session?.role === "creator";
function flagshipPanels(canCapture) {
  return `<section class="xvi-crystal xvi-status" aria-label="${t("وضعیت دستیار", "Assistant status")}">
    <h2>${t("وضعیت دستیار", "Assistant status")}</h2>
    <div class="xvi-status-layout"><div class="xvi-status-ring" aria-hidden="true">${crystalIcon("audio")}</div>
      <dl>
        <div><dt>${t("گفت‌وگو با مدل", "Model chat")}</dt><dd>${!review && session?.chatAvailable ? t("در این نشست فعال است", "Enabled for this session") : t("در این نشست غیرفعال است", "Disabled for this session")}</dd></div>
        <div><dt>${t("میکروفون مرورگر", "Browser microphone")}</dt><dd>${canCapture ? t("نیازمند اجازهٔ شما", "Requires your permission") : t("در دسترس نیست", "Unavailable")}</dd></div>
        <div><dt>${t("حالت نشست", "Session mode")}</dt><dd>${review ? previewLabel() : t("ورود انجام شده", "Signed in")}</dd></div>
      </dl>
    </div>
  </section>
  <section class="xvi-crystal xvi-greeting">
    <h2>${flagshipCreator() ? t("سلام، سازنده", "Hello, Creator") : t("درود", "Welcome")}</h2>
    <p>${t("من <strong>جارویس</strong> هستم", "I am <strong>JARVIS</strong>")}</p>
    <p>${t("دستیار هوشمند و همراه خلاق شما در شادوِرس", "Your assistant and creative partner in SHADVERSE")}</p>
    ${crystalWaves()}
  </section>`;
}
function flagshipDock() {
  const creator = flagshipCreator();
  return `<div class="xvi-dock" role="group" aria-label="${t("میان‌برهای دستیار", "Assistant shortcuts")}">
    ${flagshipLink("monitor", "tools", t("ابزارها", "Tools"))}
    ${creator ? flagshipLink("studio-video", "video", t("ویدئو", "Video")) : ""}
    ${creator ? flagshipLink("vision", "image", t("تصویر", "Image")) : ""}
    ${flagshipLink("tab-projects", "projects", label("projects"))}
    ${creator ? flagshipLink("studio", "studio", t("استودیو", "Studio")) : ""}
    ${flagshipLink("tab-skills", "skills", label("skills"))}
    ${flagshipLink("tab-memory", "memory", label("memory"))}
  </div>`;
}
function routeHistory(replace = false) {
  if (review || standalone || !session) return;
  const view = routeFor(page, tab);
  if (!knownRoute(view) || (!replace && history.state?.jarvisView === view)) return;
  const url = new URL(location.href);
  url.pathname = "/";
  url.searchParams.delete("flow");
  url.searchParams.delete("result");
  if (view === "main") url.searchParams.delete("view"); else url.searchParams.set("view", view);
  if (view !== "guide") url.searchParams.delete("capability");
  history[replace ? "replaceState" : "pushState"]({ jarvisView: view }, "", url);
}
function shell() {
  const creator = flagshipCreator();
  const flagship = page === "main";
  const current = routeFor(page, tab);
  const group = (index) => navigationGroups[index].filter(id => canOpenRoute(id, session, review)).map(id =>
    flagshipLink(routeAction(id), routes[id].glyph, label(routes[id].label ?? id), id === current)).join("");
  const content = flagship
    ? voice() + notice() + `<section id="assistant-chat" aria-label="${t("گفت‌وگوی متنی", "Text conversation")}">${home()}</section>`
    : { business: businessUI.view, voice, vision: vision.view, research: research.view, workspace: space,
      monitor, studio, meetings: meetingUI.view, plans, admin, guide: guideUI.view }[page]() + notice();
  return `<div class="shell xvi-shell product-shell${flagship ? "" : " dna-shell product-interior" + (page === "voice" ? " voice-shell" : " orbit-shell") + (page === "admin" ? " nexus-shell" : "")}" data-page="${page}"${page === "workspace" ? ` data-workspace="${safe(tab)}"` : ""}>
    ${flagship ? "" : room()}
    <button type="button" class="scrim ${drawer ? "open" : ""}" data-action="menu" aria-label="${t("بستن منو", "Close menu")}"></button>
    <aside id="product-navigation" aria-label="${t("پیمایش محصول","Product navigation")}" class="rail xvi-rail xvi-crystal${drawer ? " open" : ""}">
      ${button("menu", icon("close"), "iconbtn drawerclose")}
      <div class="xvi-rail-title"><strong dir="ltr">JARVIS</strong><span>${t("دستیار هوشمند شادوِرس", "SHADVERSE AI assistant")}</span></div>
      <nav aria-label="${t("پیمایش اصلی", "Primary navigation")}">${group(0)}</nav>
      <details class="xvi-more" open><summary>${t("بخش‌های بیشتر", "More sections")}</summary>
        <nav aria-label="${t("بخش‌های بیشتر", "More sections")}">${group(1)}</nav>
      </details>
      <div class="xvi-signature">${signature()}<small dir="ltr">SHADVERSE ©</small>
        <bdi>${review ? previewLabel() : safe(session.name)}</bdi></div>
      ${button("logout", icon("logout") + t("خروج", "Sign out"), "xvi-crystal xvi-signout")}
    </aside>
    <main class="main xvi-main"${drawerInert(1050)}>
      <header class="xvi-top">
        <div class="xvi-profile xvi-crystal">
          <span aria-hidden="true">${creator ? crystalIcon("admin") : icon("user")}</span>
          <strong><bdi>${review ? previewLabel() : safe(session.name)}</bdi></strong>
        </div>
        <div class="xvi-brand xvi-crystal">${signature()}<div>
          <strong dir="ltr">SHADVERSE <span aria-hidden="true">|</span> <bdi lang="fa">شادوِرس</bdi></strong>
          <small dir="ltr">AI CREATIVE STUDIO</small></div>
        </div>
        <div class="xvi-top-tools xvi-crystal">
          ${button("menu", icon("menu"), "iconbtn mobilemenu")}
          <button type="button" class="xvi-top-chat" data-action="assistant-chat" aria-label="${t("گفت‌وگوی متنی", "Text chat")}">${icon("chat")}<span>${t("متن", "Text")}</span></button>
          ${language()}
        </div>
      </header>
      <div class="page" id="product-content" tabindex="-1">${content}</div>
      <footer class="footnote"><span class="en">SHADVERSE ©</span>${attribution()}</footer>
    </main>
  </div>`;
}
function render() {
  const search = app.querySelector("#guide-search");
  const keepSearch = search && document.activeElement === search;
  const keepTitle = document.activeElement?.id === "guide-title";
  const keepDetail = document.activeElement?.id === "guide-detail-title";
  if (page !== "meetings") meetingUI.leave();
  if (!activeChat() || (app.querySelector("#business-command") && page !== "business") ||
      (app.querySelector("#conversation") && page !== "main")) textRun?.abort();
  if (page !== "admin" && app.querySelector("[data-action=bootstrap-load]")) bootstrapUI.clear();
  if ((page !== "monitor" && app.querySelector("[data-action=device-refresh]")) ||
      (page !== "admin" && app.querySelector("[data-action=device-grant]"))) deviceUI.clear();
  if (page !== "vision" && app.querySelector("[data-vision-state]")) vision.close();
  if (page !== "studio") clearTimeout(studioPoll);
  if (page !== "research" && app.querySelector("#research-title")) research.close();
  const commandInput = page === "business" && document.activeElement?.id === "business-draft" ? document.activeElement : null;
  const commandSelection = commandInput ? [commandInput.selectionStart,commandInput.selectionEnd] : null;
  const oldProductRail = app.querySelector(".product-shell .xvi-rail");
  const railPosition = oldProductRail?.scrollTop ?? 0;
  const moreOpen = oldProductRail?.querySelector(".xvi-more")?.open ?? true;
  const businessPanels = page === "business" ? [...app.querySelectorAll("[data-business-panel][open]")].map(panel => panel.id) : [];
  const old = app.querySelector(".portrait");
  if (old?.dataset.renderer)
    lastPortrait = { renderer: old.dataset.renderer, points: old.dataset.points };
  const keepPortrait = head && old?.closest(page === "main" ? ".xvi-assistant" : page === "business" ? ".business-command" : ".cinematic-voice") && activeVoice();
  if (!keepPortrait) {
    head?.close();
    head = null;
  }
  stopScope?.();
  stopScope = null;
  document.title = productName();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
  const optics = `<svg class="optics-defs" aria-hidden="true" width="0" height="0"><defs>
  <linearGradient id="jarvis-crystal-edge" x1="12%" y1="6%" x2="87%" y2="95%">
    <stop stop-color="#cca6ff"/><stop offset=".52" stop-color="#6760bd"/><stop offset="1" stop-color="#5bcee4"/>
  </linearGradient>
  <linearGradient id="jarvis-crystal-glint" x1="10%" y1="3%" x2="82%" y2="98%">
    <stop stop-color="#fcf6ff"/><stop offset=".31" stop-color="#dec8ff"/><stop offset=".68" stop-color="#e5f9ff"/><stop offset="1" stop-color="#9deaff"/>
  </linearGradient><filter id="jarvis-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feImage href="${lensMap}" width="100%" height="100%" preserveAspectRatio="none" result="normals"/><feDisplacementMap in="SourceGraphic" in2="normals" scale="19" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>`;
  app.innerHTML = optics + (page === "login" ? gate() : page === "guest" ? guest() : shell());
  const dialog = app.querySelector("#guest-auth");
  if (dialog) {
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dismissGuestAuth();
    });
    dialog.showModal();
  } else if (keepSearch) app.querySelector("#guide-search")?.focus({ preventScroll: true });
  else if (keepDetail) app.querySelector("#guide-detail-title")?.focus({ preventScroll: true });
  else if (keepTitle) app.querySelector("#guide-title")?.focus({ preventScroll: true });

  const newProductRail = app.querySelector(".product-shell .xvi-rail");
  if (newProductRail) {
    newProductRail.querySelector(".xvi-more").open = moreOpen;
    newProductRail.scrollTop = railPosition;
  }
  if (commandSelection) {
    const next = app.querySelector("#business-draft");
    next?.focus({ preventScroll:true });
    next?.setSelectionRange(...commandSelection);
  }
  for (const id of businessPanels) {
    const panel = document.getElementById(id);
    if (panel) panel.open = true;
  }
  const portrait = app.querySelector(".portrait:not([data-passive])");
  if (portrait) {
    if (keepPortrait) {
      old.setAttribute("aria-label", portrait.getAttribute("aria-label"));
      portrait.replaceWith(old);
    } else head = mountAssistantHead(portrait.querySelector("canvas"), readVoiceSignal);
    head.setState(demoState);
  }
  const scope = app.querySelector("#scope");
  if (scope) stopScope = mountScope(scope, lang === "fa");
  if (activeVoice()) syncVoice();
  if (page === "vision") vision.sync();
  for (const [action, fa, en] of [
    ["attach", "افزودن پیوست", "Attach files"],
    ["reveal", "نمایش یا پنهان کردن رمز عبور", "Show or hide password"],
    ["menu", "منوی پیمایش", "Navigation menu"],
  ]) {
    app
      .querySelectorAll(`[data-action="${action}"]`)
      .forEach((el) => el.setAttribute("aria-label", t(fa, en)));
  }
  const menu = app.querySelector(".mobilemenu");
  menu?.setAttribute("aria-expanded", String(drawer));
  menu?.setAttribute("aria-controls", "product-navigation");
  app
    .querySelectorAll(".remove")
    .forEach((el) => el.setAttribute("aria-label", t("حذف پیوست", "Remove attachment")));
}
async function api(path, body, signal, onDelta, audio = false) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    signal,
    headers: body
      ? { "Content-Type": "application/json", "X-CSRF-Token": session?.csrf || "" }
      : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (onDelta && response.ok && /^text\/event-stream(?:;|$)/iu.test(response.headers.get("content-type") ?? "")) {
    for await (const { event, payload } of readEvents(response.body, 512 * 1024)) {
      if (event === "delta" && typeof payload.text === "string") onDelta(payload.text);
      if (event === "result") return payload;
      if (event === "error") throw Error(payload.error);
    }
    throw Error("gateway");
  }
  if (audio && response.ok && /^audio\/mpeg(?:\s*;|$)/iu.test(response.headers.get("content-type") ?? ""))
    return response.arrayBuffer();
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
function errorText(code) {
  const errors = {
    skill_invalid: t("الگو، نام و شواهد انتخابی را بررسی کنید.", "Check the recipe, name and selected evidence."),
    skill_evidence_stale: t("شواهد معتبر نیستند یا تغییر کرده‌اند. دوباره جست‌وجو کنید.", "Evidence is unavailable or changed. Search again."),
    skill_version_conflict: t("نسخه تغییر کرده است. کتابخانه را تازه کنید.", "The version changed. Refresh the library."),
    skill_duplicate: t("با همین شواهد نسخه‌ای موجود است.", "A skill already has the same evidence."),
    skill_expired: t("مهلت تأیید پایان یافته است. نسخه را بازاعتبارسنجی و تأیید کنید.", "Approval has expired. Revalidate and approve this version."),
    skill_no_runs: t("برای ثبت بازخورد ابتدا این نسخه را اجرا کنید.", "Run this version before recording feedback."),
    skill_not_approved: t("ابتدا نسخهٔ فعلی را تأیید کنید.", "Approve the current version first."),
    skill_cap: t("سقف مهارت‌ها یا نسخه‌ها پر شده است.", "The skill or version limit was reached."),
    skill_missing: t("مهارت پیدا نشد.", "The skill was not found."),
    account_unavailable: t("حساب در حال حاضر فعال نیست.", "This account is currently inactive."),
    skills_unavailable: t("خواندن فهرست مهارت‌ها ممکن نشد.", "The skill inventory could not be read."),
    feature_paused: t("این قابلیت به‌طور موقت متوقف شده است.", "This feature is temporarily paused."),
    studio_provider_disabled: t("ارائه‌دهنده در دسترس نیست.", "The provider is unavailable."),
    studio_conflict: t("شناسهٔ درخواست به کار دیگری تعلق دارد.", "This request ID belongs to a different job."),
    studio_source_removed: t("سند منبع حذف شده است.", "The source document was removed."),
    studio_output: t("خروجی اعتبارسنجی نشد.", "The output failed validation."),
    studio_failed: t("کار تولید کامل نشد.", "The generation job failed."),
    studio_interrupted: t("کار تولید قطع شد.", "The generation job was interrupted."),
    studio_limit: t("سهمیهٔ ساخت گزارش پر شده است.", "The report quota has been reached."),
    studio_missing: t("سند یا کار در دسترس نیست.", "The document or job is unavailable."),
    plan_required: t("این قابلیت در طرح فعلی در دسترس نیست.", "Your current plan does not include this feature."),
    routing_invalid: t("مسیر مدل نامعتبر است.", "Invalid model route."),
    credentials: t("نام کاربری یا رمز عبور درست نیست.", "Incorrect username or password."),
    invalid: t(
      "نام کاربری باید ۳ تا ۴۸ نویسهٔ لاتین و رمز عبور دست‌کم ۱۲ نویسه باشد.",
      "Use a 3–48 character username and a password of at least 12 characters.",
    ),
    recovery: t("کد بازیابی نامعتبر یا منقضی است.", "The recovery code is invalid or expired."),
    registration_change: t("صدور یا لغو کد انجام نشد. تعداد کدهای فعال را بررسی کنید.", "The code change could not be completed. Check the active code list."),
    activation: t(
      "فعال‌سازی انجام نشد. کد و نام کاربری را بررسی کنید.",
      "Activation failed. Check the code and username.",
    ),
    memory_import: t("فایل حافظه معتبر نیست. خروجی JSON جارویس را انتخاب کنید.", "Invalid memory file. Use a JARVIS JSON export."),
    smoke_unarmed: t("مجوز آزمون یا دسترسی به کلید معتبر نیست.", "The test authorization or credential is unavailable."),
    smoke_consumed: t("مجوز این آزمون قبلاً مصرف شده است.", "The test authorization has already been consumed."),
    paid_closed: t("مسیر پولی بسته است.", "The paid route is closed."),
    paid_budget: t("سقف هزینه برای رزرو این درخواست کافی نیست.", "The budget cannot cover this reservation."),
    paid_duplicate: t("این درخواست قبلاً ارسال شده است. وضعیت آن را در مدیریت مصرف بررسی کنید.", "This request was already sent. Check its status in usage management."),
    paid_request_id: t("شناسهٔ درخواست پولی معتبر نیست.", "The paid request ID is invalid."),
    paid_metering: t("مصرف درخواست قابل تطبیق نبود. مسیر پولی متوقف شد.", "Usage could not be reconciled. The paid route was stopped."),
    paid_approval: t("بودجه یا شرایط تأیید معتبر نیست.", "The budget or approval terms are invalid."),
    provider_quota: t("ارائه‌دهنده به سقف مصرف رسیده است. پیش‌نویس حفظ شد. پس از آزاد شدن سهمیه دوباره تلاش کنید.",
      "The provider quota was reached. Your draft was kept. Try again after the quota resets."),
    route_quota: t("سقف درخواست‌های این مسیر برای امروز پر شده است.", "The route’s daily request limit has been reached."),
    conversation_missing: t("گفت‌وگو یا پروژهٔ آن در دسترس نیست.", "The conversation or its project is unavailable."),
    conversation_cap: t("سقف گفت‌وگوهای ذخیره‌شده پر است.", "The saved conversation limit has been reached."),
    gateway_timeout: t("زمان انتظار پاسخ پایان یافت. می‌توانید دوباره تلاش کنید.", "The response timed out. You can retry."),
    gateway: t(
      "دریافت پاسخ از جارویس ممکن نشد. دوباره تلاش کنید.",
      "JARVIS could not respond. Try again.",
    ),
    file_invalid: t("فایل متنی UTF-8 با نام معتبر و حداکثر ۱ مگابایت انتخاب کنید.", "Choose a valid UTF-8 text file up to 1 MiB."),
    file_processor: t("پردازشگر این قالب آماده نیست.", "The processor for this format is unavailable."),
    file_busy: t("پردازشگر مشغول است. دوباره امتحان کنید.", "The document processor is busy. Try again."),
    file_missing: t("فایل در حساب شما پیدا نشد.", "This file was not found in your account."),
    integration_scope: t("مجوز این اتصال فعال نیست.", "Connector permission is inactive."),
    integration_invalid: t("درخواست اتصال معتبر نیست.", "Invalid connector request."),
    project_missing: t("پروژه در حساب شما پیدا نشد.", "This project was not found in your account."),
    reminder_missing: t("یادآور دیگر در فهرست سررسید نیست.", "This reminder is no longer due."),
    reminder_invalid: t("زمانی در آینده و حداکثر تا یک سال دیگر انتخاب کنید.", "Choose a future time within the next year."),
    task_closed: t("یادآور فقط برای وظیفهٔ باز تنظیم می‌شود.", "Reminders can be scheduled for open tasks."),
    workspace_query: t("عبارت جست‌وجو نامعتبر است.", "The search phrase is invalid."),
    recent_login: t("برای این تغییر حساس، دوباره وارد شوید.", "Sign in again to make this sensitive change."),
    account_revoked: t("این حساب باطل شده است.", "This account has been revoked."),
    task_missing: t("این وظیفه در پروژه پیدا نشد.", "This task was not found in the project."),
    task_invalid: t("عنوان معتبر وظیفه را وارد کنید.", "Enter a valid task title."),
    task_cap: t("حداکثر ۱۰۰ وظیفه در هر پروژه مجاز است.", "Each project can hold up to 100 tasks."),
    workflow_invalid: t("پروژه و زمان آیندهٔ معتبر انتخاب کنید.", "Choose a project and a valid future time."),
    workflow_missing: t("زمان‌بندی در دسترس نیست.", "This schedule is unavailable."),
    workflow_limit: t("سهمیهٔ زمان‌بندی پر شده است.", "Your schedule limit is full."),
    intent_invalid: t("برای نمونه بنویسید «ساخت پروژه نمونه»، «ساخت وظیفه گزارش» یا «یادآوری وظیفه گزارش تا ۳۰ دقیقه دیگر».", "Try ‘create project Example’, ‘add task Report’, or ‘remind task Report in 30 minutes’."),
    ocr_unavailable: t("پردازشگر OCR یا زبان انتخابی در دسترس نیست.", "The OCR worker or selected language is unavailable."),
    ocr_failed: t("استخراج متن محلی کامل نشد.", "Local text extraction did not complete."),
    intent_missing: t("مهلت اقدام پایان یافته است؛ دوباره بازبینی کنید.", "The action expired. Review it again."),
    project_invalid: t("نام معتبر پروژه را وارد کنید.", "Enter a valid project name."),
    project_cap: t("حداکثر ۵۰ پروژه مجاز است.", "You can save up to 50 projects."),
    file_cap: t("به سقف ذخیره‌سازی فایل رسیده‌اید.", "Your file storage limit has been reached."),
    note_duplicate: t("یک یادداشت یکسان در این دامنه وجود دارد.", "This scope already contains the same note."),
    context_scope: t("دامنهٔ حافظه در دسترس نیست.", "This memory scope is unavailable."),
    context_stale: t("حافظه تغییر کرده است. دوباره جست‌وجو کنید.", "The context changed. Find relevant memory again."),
    note_unavailable: t("یادداشت تغییر کرده یا در دسترس نیست. دوباره آن را انتخاب کنید.", "The note changed or is unavailable. Select it again."),
    note_missing: t("این یادداشت در حساب شما پیدا نشد.", "This note was not found in your account."),
    note_cap: t("به سقف ۱۰۰ یادداشت رسیده‌اید.", "Your account has reached its 100-note limit."),
    duplex_unavailable: t("صدای طبیعی جارویس برای این نشست فعال نیست یا سهمیهٔ صوتی در دسترس نیست.",
      "JARVIS natural voice is disabled for this session or its voice allocation is unavailable."),
    duplex_device: t("مرورگر از دریافت و پخش هم‌زمان صدا پشتیبانی نمی‌کند.", "This browser does not support simultaneous input and playback."),
    duplex_budget: t("ماندهٔ سهمیهٔ صوتی کافی نیست.", "The remaining voice allocation is insufficient."),
    duplex_quote: t("هزینهٔ این درخواست صوتی تأیید نشد.", "The audio request quote could not be approved."),
    duplex_provider: t("ارائه‌دهندهٔ صدا پاسخ معتبری نداد. متن پاسخ در تاریخچه در دسترس است.", "The speech provider did not return valid audio or text. Any completed reply is in history."),
    speech_local: t("بازشناسی فارسی روی دستگاه در دسترس نیست. از گفت‌وگوی متنی استفاده کنید.", "Local Persian recognition is unavailable. Use Text chat."),
    speech_permission: voiceCapabilities().platform.startsWith("ios")
      ? t("دسترسی میکروفون رد شد. مجوز این وب‌سایت را در Safari بررسی کنید یا از دیکتهٔ صفحه‌کلید استفاده کنید.",
        "Microphone access was denied. Check the site permission in Safari or use keyboard dictation.")
      : t("دسترسی میکروفون رد شد. مجوز مرورگر را بررسی کنید یا از دیکتهٔ صفحه‌کلید استفاده کنید.",
        "Microphone access was denied. Check browser permissions or use keyboard dictation."),
    speech_service: t("سرویس بازشناسی مرورگر در دسترس نیست. از دیکتهٔ صفحه‌کلید یا ورودی متنی استفاده کنید.",
      "The browser recognition service is unavailable. Use keyboard dictation or type."),
    speech_audio: t("سامانهٔ صوتی مرورگر آماده نشد. دوباره روی کنترل صدا بزنید.",
      "The browser audio session could not be opened. Tap the audio control again."),
    speech_mic: t("میکروفون در دسترس نیست. دستگاه یا مجوز مرورگر را بررسی کنید و از گفت‌وگوی متنی استفاده کنید.", "Microphone unavailable. Check the device or browser permission and use text chat."),
    speech_busy: t("نوبت صوتی دیگری فعال است.", "Another voice operation is running."),
    speech_empty: t("گفتار تشخیص داده نشد. دوباره تلاش کنید یا پیام را بنویسید.", "No speech was recognized. Try again or type your message."),
    speech_playback: t("پخش فارسی در دسترس نیست. پاسخ در گفت‌وگوی متنی آماده است.", "Persian playback is unavailable. The reply is in Text chat."),
    no_model: t("مدل تأییدشده‌ای برای این درخواست در دسترس نیست.", "No approved model is available for this request."),
    token_budget: t("سهمیهٔ توکن امروز برای این درخواست کافی نیست.", "Today's token budget is insufficient for this request."),
    busy: t(
      "جارویس هنوز در حال آماده‌کردن پاسخ قبلی است.",
      "JARVIS is still preparing the previous reply.",
    ),
    auth: t("نشست پایان یافته است. دوباره وارد شوید.", "Your session has ended. Sign in again."),
    archived: t("گفت‌وگوی فعلی بایگانی شده است.", "The current conversation is archived."),
    limit: t(
      "تلاش‌های زیادی انجام شده است. ده دقیقهٔ دیگر دوباره تلاش کنید.",
      "Too many attempts. Try again in ten minutes.",
    ),
  };
  return (
    errors[code] ||
    t("درخواست انجام نشد. اتصال خود را بررسی کنید.", "Request failed. Check your connection.")
  );
}
function returnToGate() {
  stopAudio();
  clearWorkspace();
  session = null;
  page = entryPage;
  authIntent = authCapability = null;
  draft = "";
  files = [];
  drawer = false;
  feedback = errorText("auth");
  render();
  if (guideActive()) void guideUI.refresh();
}
function mergeTurns(batch) {
  const existing = new Map(turns.map((turn) => [turn.id, turn]));
  for (const turn of batch) existing.set(turn.id, turn);
  turns = [...existing.values()].sort((a, b) => a.id - b.id);
}
async function loadConversation(before = null, control) {
  if ((!session?.customer && session?.role !== "creator") || historyLoading) return;
  const requester = session;
  const requested = currentThread;
  historyLoading = true;
  if (control) control.disabled = true;
  try {
    const params = new URLSearchParams();
    if (before !== null) params.set("before", before);
    if (requested) params.set("thread", requested.id);
    const data = await api("conversation" + (params.size ? "?" + params : ""));
    if (session !== requester || currentThread?.id !== requested?.id) return;
    mergeTurns(data.turns);
    historyLoaded = true;
    historyBefore = data.before;
    historyError = "";
  } catch (error) {
    if (session !== requester) return;
    if (error.message === "auth") returnToGate();
    else historyError = t("بارگیری تاریخچه ممکن نشد.", "Conversation history could not be loaded.");
  } finally {
    if (session === requester && currentThread?.id === requested?.id) {
      historyLoading = false;
      if (page === "main") render();
    }
  }
}
function selectConversation(thread) {
  const active = currentThread?.id ?? null;
  const next = thread?.id ?? null;
  if (active !== next) {
    if (voiceRun) stopAudio();
    threadDrafts.set(active, draft);
    draft = threadDrafts.get(next) ?? "";
    files = [];
  }
  currentThread = thread;
  voiceTranscript = voiceReply = "";
  voiceRetry = voiceDraftReady = false;
  turns = [];
  historyBefore = null;
  historyLoaded = historyLoading = false;
  historyError = chatFeedback = "";
  selectedMemory = rankedMemory = actionPlan = retryMessage = null;
  includeEarlierQuestions = includeBootstrap = false;
  textLatency = null;
  void loadConversation();
}
async function updateConversationCatalog(operation, fields = {}) {
  if (catalogBusy || !session || page !== "main") return;
  const requester = session;
  catalogBusy = true;
  threadFeedback = "";
  try {
    if (operation === "search") conversationQuery = fields.query.trim();
    if (["create", "rename", "delete"].includes(operation)) {
      const result = await api("conversations", { operation, ...fields });
      if (session !== requester || page !== "main") return;
      if (operation === "create" || operation === "delete") {
        conversationQuery = "";
        selectConversation(result.thread ?? null);
        if (operation === "delete") threadDrafts.delete(fields.id);
      } else currentThread = result.thread;
    }
    const [result, workspace] = await Promise.all([
      api("conversations", conversationQuery ? { operation: "search", query: conversationQuery } : undefined),
      projectsLoaded ? null : api("actions"),
    ]);
    if (session !== requester || page !== "main") return;
    if (workspace) {
      projects = workspace.projects.map(({ name }) => name);
      projectIds = new Map(workspace.projects.map(({ name, id }) => [name, id]));
      dueReminders = workspace.dueReminders;
      projectsLoaded = true;
    }
    conversationThreads = result.threads;
  } catch (error) {
    if (session !== requester || page !== "main") return;
    if (error.message === "auth") returnToGate();
    else threadFeedback = errorText(error.message);
  } finally {
    if (session === requester) {
      catalogBusy = false;
      if (page === "main") render();
    }
  }
}
async function startNaturalVoice() {
  if (voiceRun) return runPersianTurn();
  const issue = session?.voicePaused || session?.chatConnection === "paused" ? "feature_paused"
    : !session?.duplexVoice ? "duplex_unavailable" : !voiceConnected() ? "no_model"
      : !duplexAudioAvailable() ? "duplex_device" : null;
  if (issue) {
    demoState = issue === "feature_paused" ? "paused" : "error";
    micState = errorText(issue);
    syncVoice();
    return;
  }
  if (!confirm(t(
    "با شروع گفت‌وگو، گفتار و متن پاسخ برای پردازش به نبغه ارسال می‌شوند و هزینهٔ صوتی ممکن است کسر شود. شروع شود؟",
    "Starting voice sends speech and reply text to Nabeghe for processing and may incur voice charges. Start?"))) {
    micState = t("گفت‌وگوی صوتی آغاز نشد.", "Voice conversation was not started.");
    syncVoice();
    return;
  }
  await runPersianTurn(true, null, false, false, true);
}
async function runPersianTurn(continuous = false, retry = null, reviewOnly = false, useBrowser = false, duplex = false) {
  if (voiceRun) {
    stopAudio();
    demoState = "paused";
    voiceRetry = voiceDraftReady = false;
    voiceReply = "";
    micState = t("نوبت صوتی لغو شد.", "Voice turn canceled.");
    syncVoice();
    return;
  }
  if (sending || audioOpening) {
    micState = errorText("busy");
    syncVoice();
    return;
  }
  const requester = session;
  if (!requester || requester.customer || requester.voicePaused) return;
  const originPage = page;
  const thread = originPage === "business" ? null : currentThread;
  const projectId = originPage === "business" ? null : chatScope();
  const routeChoice = routingChoice;
  const paidRoute = manualPaidRoute(routeChoice);
  let memory = originPage === "business" ? null : selectedMemory;
  let context = originPage === "business" ? null : rankedMemory;
  const capabilities = voiceCapabilities();
  const needsMic = retry === null;
  const browserSpeech = !duplex && needsMic && (useBrowser || !capabilities.localProbe) && capabilities.recognition &&
    confirm(t("بازشناسی خود دستگاه تأیید نشده است. سرویس گفتار مرورگر ممکن است صدای شما را به ارائه‌دهندهٔ مرورگر بفرستد. اجازه می‌دهید؟",
      "On-device recognition is unconfirmed. Your browser’s speech service may send audio to its provider. Allow it?"));
  stopAudio();
  const controller = new AbortController();
  voiceRun = controller;
  voiceStopAt = null;
  sending = true;
  demoState = needsMic ? "idle" : "thinking";
  micState = needsMic ? t("در انتظار مجوز میکروفون…", "Waiting for microphone permission…")
    : t("در حال آماده‌سازی متن…", "Preparing the transcript…");
  syncVoice();
  const lifetime = AbortSignal.any([controller.signal, AbortSignal.timeout(duplex ? 10 * 60_000 : 180_000)]);
  let started, timing, completed = false, admissionTimer, lease, audio, turnController;
  const interrupted = new DOMException("Voice interrupted by speech", "AbortError");
  try {
    if (duplex) {
      audio = duplexAudio = new DuplexAudio(lifetime, () => {
        if (["thinking", "speaking"].includes(demoState) && turnController && !turnController.signal.aborted) {
          voiceStopAt = performance.now();
          turnController.abort(interrupted);
        }
      });
      const grant = api("voice/duplex", { confirm: true }, lifetime).then((value) => { lease = value.lease; });
      await Promise.all([audio.open(), grant]);
    } else {
      if (needsMic && !microphoneAvailable()) throw Error("speech_mic");
      // Make the microphone prompt in the tap. The fresh server admission must
      // also succeed before opening recognition.
      await Promise.all([api("voice/admission", undefined, lifetime),
        needsMic ? authorizeMicrophone(lifetime) : null]);
    }
    admissionTimer = setInterval(() => {
      void api(duplex ? "voice/admission?duplex=1" : "voice/admission", undefined, lifetime).catch((error) => {
        if (lifetime.aborted) return;
        if (error.message === "auth") returnToGate();
        else if (error.message === "feature_paused") {
          controller.abort(error);
          demoState = "paused";
          micState = errorText(error.message);
          syncVoice();
        }
      });
    }, 3000);
    do {
      turnController = new AbortController();
      const signal = AbortSignal.any([lifetime, turnController.signal]);
      try {
        started = performance.now();
        timing = {};
        if (!audio) voiceTiming = timing;
        let speechEnd = null;
        completed = false;
        voiceTranscript = voiceReply = "";
        voiceRetry = voiceDraftReady = false;
        if (retry === null) {
          demoState = "listening";
          micState = t("به فارسی صحبت کنید.", "Speak in Persian.");
          syncVoice();
        }
        let message = retry;
        if (audio) {
          const wav = await audio.listen();
          voiceTiming = timing;
          speechEnd = performance.now();
          timing.speechEndMs = Math.round(speechEnd - started);
          demoState = "thinking";
          micState = t("در حال تبدیل گفتار به متن…", "Transcribing speech…");
          syncVoice();
          const result = await api("voice/transcribe", { lease, id: crypto.randomUUID(), wav }, signal);
          message = result.transcript;
          if (!message) continue;
        } else if (message === null) {
          const listening = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
          message = await recognizePersian(listening, () => {
            speechEnd = performance.now();
            timing.speechEndMs = Math.round(speechEnd - started);
          }, { browserSpeech });
        }
        message = message.slice(0, 4000).trim();
        const transcribed = performance.now();
        timing.transcriptionMs = Math.round(transcribed - started);
        if (speechEnd !== null) timing.finalizationMs = Math.round(transcribed - speechEnd);
        signal.throwIfAborted();
        voiceTranscript = message;
        if (reviewOnly) {
          voiceDraftReady = true;
          demoState = "paused";
          micState = t("متن برای بازبینی آماده است و ارسال نشده است.", "The transcript is ready to review. It has not been sent.");
          return;
        }
        if (openBusinessRequest(message)) return;
        if (page === "business" && !voiceConnected()) throw Error("no_model");
        if (adaptiveIntent(message)) {
          openAdaptiveRequest(message);
          return;
        }
        if (paidRoute && !confirmPaidSubmission(paidRoute, message)) {
          voiceDraftReady = true;
          demoState = "paused";
          micState = t("ارسال پولی تأیید نشد. متن برای بازبینی باقی ماند.", "Paid dispatch was declined. The transcript is available for review.");
          return;
        }
        const payload = { message, channel: "voice", stream: true, projectId,
          ...(thread && { threadId: thread.id }), ...(routeChoice && { routing: routeChoice }) };
        if (lease) payload.voiceDuplexLease = lease;
        if (paidRoute) payload.paidRequestId = paidSubmission.id;
        if (memory) payload.memory = memory.ref;
        else if (context?.message === message && context.scope.projectId === projectId && context.scope.threadId === thread?.id && context.context.length)
          payload.memoryContext = { ...context.scope,
            refs: context.context.map(({ id, updated, kind }) => [id, updated, kind]) };
        demoState = "thinking";
        micState = t("جارویس در حال آماده‌کردن پاسخ است…", "JARVIS is preparing a reply…");
        syncVoice();
        const approvedNote = memory;
        const approvedContext = payload.memoryContext && context;
        if (payload.memory) memory = null;
        if (payload.memoryContext) context = null;
        const { reply, turn, voicePlaybackTicket } = await api("chat", payload, signal, (text) => {
          if (signal.aborted || voiceRun !== controller || session !== requester) return;
          voiceReply += text;
          const output = app.querySelector("#voice-reply");
          if (output) { output.textContent = voiceReply; output.hidden = false; }
          if (timing.firstTextMs === undefined && text.trim())
            timing.firstTextMs = Math.round(performance.now() - transcribed);
        });
        signal.throwIfAborted();
        if (session !== requester || page !== originPage) return;
        if (paidRoute) paidSubmission = null;
        if (approvedNote && selectedMemory === approvedNote) selectedMemory = null;
        if (approvedContext && rankedMemory === approvedContext) rankedMemory = null;
        if (originPage === "business") historyLoaded = false;
        else if (currentThread === thread) mergeTurns([turn]);
        completed = true;
        voiceReply = reply;
        const speaking = () => {
          demoState = "speaking";
          micState = t("پاسخ جارویس", "JARVIS reply");
          syncVoice();
          timing.firstPlaybackMs = Math.round(performance.now() - transcribed);
        };
        if (audio) {
          if (!voicePlaybackTicket) throw Error("duplex_unavailable");
          const bytes = await api("voice/synthesize", { lease, ticket: voicePlaybackTicket }, signal, null, true);
          await audio.play(bytes, signal, speaking);
        } else if (deviceVoice) {
          const voice = await awaitPersianVoice(signal);
          signal.throwIfAborted();
          if (!voice) {
            micState = errorText("speech_playback");
            break;
          }
          await speakPersian(reply, voice, signal, {
            onStart: speaking,
            onCancel() {
              if (voiceStopAt !== null) timing.interruptMs = Math.round(performance.now() - voiceStopAt);
            },
          });
        }
        timing.totalMs = Math.round(performance.now() - started);
        micState = t("پاسخ در گفت‌وگوی متنی هم در دسترس است.", "The reply is also in Text chat.");
      } catch (error) {
        if (turnController.signal.reason !== interrupted || lifetime.aborted) throw error;
        if (timing && voiceStopAt !== null) timing.interruptMs = Math.round(performance.now() - voiceStopAt);
      }
    } while (continuous && !lifetime.aborted);
  } catch (error) {
    if (!controller.signal.aborted && session === requester) {
      if (error.message === "auth") returnToGate();
      else {
        const reason = error.name === "TimeoutError" && !voiceTranscript ? "speech_empty" : error.message;
        if (["speech_local", "speech_permission", "speech_mic", "speech_service", "speech_empty", "duplex_device"].includes(reason))
          voiceKeyboard = true;
        if (!completed) {
          voiceReply = "";
          voiceRetry = Boolean(voiceTranscript) && ["gateway", "gateway_timeout", "busy", "no_model", "token_budget", "route_quota", "provider_quota"].includes(reason);
        }
        demoState = ["gateway", "gateway_timeout", "no_model"].includes(reason) ? "disconnected"
          : reason === "feature_paused" ? "paused" : "error";
        micState = errorText(reason);
      }
    }
  } finally {
    clearInterval(admissionTimer);
    if (duplex && !lease) controller.abort();
    audio?.close();
    if (duplexAudio === audio) duplexAudio = null;
    if (lease && session === requester) void api("voice/duplex", { end: lease }).catch(() => {});
    if (session === requester && timing) timing.totalMs ??= Math.round(performance.now() - started);
    if (voiceRun === controller) {
      voiceRun = null;
      sending = false;
      if (["listening", "thinking", "speaking"].includes(demoState)) demoState = "idle";
      if (activeVoice()) syncVoice();
    }
  }
}
app.addEventListener("change", (event) => {
  if (page === "business" && session && !review) businessUI.change(event.target);
  if (event.target.matches("#admin-report-filter [name=period]"))
    event.target.form.querySelector(".report-dates").hidden = event.target.value !== "custom";
});
app.addEventListener("invalid", (event) => {
  const date = event.target.closest("#business-ledger .business-entry-date input");
  if (date) date.closest("details").open = true;
}, true);

app.addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.id === "auth" && !standalone) {
    if (authInFlight) event.preventDefault();
    authInFlight = true;
    form.querySelector("[type=submit]").disabled = true;
    return;
  }
  if (form.matches(".operator-recovery")) {
    if (!confirm(t("هویت مالک حساب را بررسی کرده‌اید و کد خصوصی تحویل می‌شود؟", "Have you verified the account holder and will you deliver the code privately?")))
      event.preventDefault();
    return;
  }
  event.preventDefault();
  if (form.id === "voice-keyboard" && activeVoice() && voiceKeyboard && !voiceRun) {
    const message = form.querySelector("textarea").value.trim();
    if (message) await runPersianTurn(false, message);
    return;
  }
  if (page === "workspace" && tab === "skills" && session && !review &&
      ["personal-find", "personal-author", "personal-feedback", "personal-run-feedback", "personal-guidance", "personal-retention", "personal-evidence-review", "personal-rebuild", "adaptive-request", "adaptive-profile"].includes(form.id))
    return personalSkillsUI.submit(form, event.submitter);
  if (form.id === "paid-budget" && page === "admin" && session?.modelAdmin) {
    const requester = session;
    const limits = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
    if (event.submitter) event.submitter.disabled = true;
    try {
      const registry = await api("models", { operation: "paid_approve", terms: modelRegistry.paid.terms, limits });
      const updated = await api("session");
      if (session === requester && page === "admin") {
        modelRegistry = registry;
        Object.assign(requester, updated);
        routingChoice = null;
        modelChoices = null;
      }
    } catch (error) {
      if (session === requester) feedback = errorText(error.message);
    }
    if (session === requester && page === "admin") render();
    return;
  }
  if (form.id === "admin-report-filter" && page === "admin" && session?.sessionAdmin) {
    if (reportSnapshot?.busy) return;
    const formData = new FormData(form);
    const params = new URLSearchParams({ period: formData.get("period") });
    if (formData.get("period") === "custom") {
      params.set("from", formData.get("from"));
      params.set("to", formData.get("to"));
    }
    const requester = session;
    const snapshot = reportSnapshot = { params, busy: true };
    form.querySelector("button").disabled = true;
    form.nextElementSibling.textContent = t("در حال دریافت گزارش…", "Loading report…");
    try {
      snapshot.data = await api("admin/reports?" + params);
    } catch (error) {
      if (session !== requester || page !== "admin" || snapshot !== reportSnapshot) return;
      if (error.message === "auth") returnToGate();
      else snapshot.error = errorText(error.message);
    } finally {
      snapshot.busy = false;
      if (session === requester && page === "admin" && snapshot === reportSnapshot) {
        render();
        app.querySelector("#admin-report-filter button")?.focus({ preventScroll: true });
      }
    }
    return;
  }
  if (form.id === "workspace-search" && session && !review && page === "workspace") {
    const query = new FormData(form).get("query").trim();
    if (!query || workspaceSearch?.busy) return;
    const state = workspaceSearch = { query, busy: true };
    const requester = session;
    render();
    try {
      const result = await api("workspace/search", { query, projectId: memoryScope() });
      if (session === requester && workspaceSearch === state) state.results = result.results;
    } catch (error) {
      if (session !== requester || workspaceSearch !== state) return;
      if (error.message === "auth") returnToGate();
      else state.error = errorText(error.message);
    } finally {
      if (session === requester && workspaceSearch === state) {
        state.busy = false;
        if (page === "workspace") render();
      }
    }
    return;
  }
  if (form.id === "plan-redeem" && page === "plans" && session?.role === "member") {
    const requester = session;
    const { code } = Object.fromEntries(new FormData(form));
    form.querySelector("button").disabled = true;
    try {
      const result = await api("subscription", { code });
      if (session !== requester || page !== "plans") return;
      if (requester.customer) requester.entitlement = result.membership;
      else requester.membership = result.membership;
      feedback = t("طرح آزمایشی فعال شد.", "Test plan activated.");
    } catch (error) {
      if (session !== requester || page !== "plans") return;
      if (error.message === "auth") return returnToGate();
      feedback = errorText(error.message);
    }
    render();
    return;
  }
  if (page === "admin" && session?.sessionAdmin && ["admin-account-search", "admin-plan-issue"].includes(form.id)) {
    const values = Object.fromEntries(new FormData(form));
    if (form.id === "admin-account-search") await refreshAdmin(values.query.trim(), "");
    else if (confirm(t("کد اختصاصی این حساب صادر شود؟", "Issue an account-bound code?"))) {
      form.querySelector("button").disabled = true;
      await changeAdmin({ operation: "plan_issue", ...values });
      app.querySelector("#admin-codes")?.scrollIntoView({ block: "start" });
    }
    return;
  }
  if (["thread-search", "thread-create", "thread-rename"].includes(form.id)) {
    if (sending && form.id !== "thread-search") return;
    const values = new FormData(form);
    const op = form.id.slice("thread-".length);
    await updateConversationCatalog(op, op === "search" ? { query: values.get("query") }
      : op === "create" ? { title: values.get("title"), projectId: values.get("project") || null }
        : { title: values.get("title"), id: currentThread?.id });
    return;
  }
  if (page === "business" && session && !review && form.dataset.businessOperation) return businessUI.submit(form);
  if (form.id === "conversation" || form.id === "business-command") {
    const businessTurn = form.id === "business-command";
    const message = (businessTurn ? businessDraft : draft).trim();
    if (!sending && (businessTurn || !files.length) && openBusinessRequest(message)) return;
    if (!businessTurn && session && !review && !sending && !files.length && adaptiveIntent(draft)) {
      openAdaptiveRequest(draft);
      return;
    }
    if (!session?.chatAvailable || sending) return;
    if (!message || (!businessTurn && files.length)) {
      if (businessTurn) return;
      chatFeedback = files.length
        ? t(
            "ارسال پیوست فعال نیست. برای ارسال متن، پیوست‌ها را بردارید.",
            "Attachments are unavailable. Remove them to send text.",
          )
        : t("ابتدا متن پیام را بنویسید.", "Write a message first.");
      form.parentElement.querySelector(".status").textContent = chatFeedback;
      return;
    }
    const paidRoute = !businessTurn && manualPaidRoute();
    if (paidRoute) {
      if (!confirmPaidSubmission(paidRoute, message)) return;
    }
    const requester = session;
    const run = new AbortController();
    textRun = run;
    partialReply = "";
    textLatency = null;
    sending = true;
    chatFeedback = "";
    if (businessTurn) {
      businessReply = "";
      businessFeedback = t("جارویس در حال آماده‌کردن پاسخ است…","JARVIS is preparing a reply…");
    } else retryMessage = null;
    render();
    try {
      const memory = businessTurn ? null : selectedMemory;
      const ranked = !businessTurn && rankedMemory?.message === message && rankedMemory.scope.projectId === chatScope() && rankedMemory.scope.threadId === currentThread?.id ? rankedMemory : null;
      const payload = { message, ...(businessTurn ? { projectId: null } : {
        projectId: chatScope(), ...(currentThread ? { threadId: currentThread.id } : {}),
        ...(routingChoice ? { routing: routingChoice } : {}),
      }) };
      if (paidRoute) payload.paidRequestId = paidSubmission.id;
      if (memory) payload.memory = memory.ref;
      else if (ranked?.context.length) {
        payload.memoryContext = { ...ranked.scope,
          refs: ranked.context.map(({ id, updated, kind }) => [id, updated, kind]) };
      }
      const { turn, latency, reply } = await api("chat", { ...payload, stream: true }, run.signal, (text) => {
        if (session !== requester || textRun !== run || run.signal.aborted) return;
        partialReply += text;
        const preview = app.querySelector("#stream-reply");
        if (preview) {
          preview.hidden = false;
          preview.firstElementChild?.classList.add("turn");
          preview.querySelector("p").textContent = partialReply;
        }
      });
      if (session !== requester || run.signal.aborted) return;
      if (paidRoute) paidSubmission = null;
      if (businessTurn) {
        historyLoaded = false;
        businessReply = reply ?? turn?.reply ?? partialReply;
        businessFeedback = "";
        if (businessDraft.trim() === message) businessDraft = "";
      } else {
        textLatency = latency ?? null;
        mergeTurns([turn]);
        if (selectedMemory === memory) selectedMemory = null;
        if (rankedMemory === ranked) rankedMemory = null;
        if (draft.trim() === message) draft = "";
      }
    } catch (err) {
      if (session !== requester) return;
      if (err.message === "auth") {
        returnToGate();
        return;
      }
      if (!businessTurn && !paidRoute && !run.signal.aborted && ["gateway", "gateway_timeout", "busy", "no_model", "token_budget", "route_quota", "provider_quota"].includes(err.message))
        retryMessage = message;
      const status = run.signal.aborted ? t("پاسخ متوقف شد.", "Response stopped.") : errorText(err.message);
      if (businessTurn) businessFeedback = status;
      else {
        if (err.message === "note_unavailable") selectedMemory = null;
        if (err.message === "context_stale") rankedMemory = null;
        chatFeedback = status;
      }
    } finally {
      if (textRun === run) {
        textRun = null;
        partialReply = "";
        sending = false;
      }
    }
    if (session !== requester) return;
    if (activeChat()) {
      render();
      if (!businessTurn && page === "main") app.querySelector(".thread .turn:last-child")?.scrollIntoView({ block: "nearest" });
    }
    return;
  }
  if (page === "meetings" && form.id.startsWith("meeting-")) {
    await meetingUI.submit(form);
    return;
  }
  if (form.id === "document-ocr" && workspaceDocuments() && documentPreview) {
    const requester = session, id = documentPreview.id, scope = memoryScope();
    const fields = new FormData(form);
    form.querySelector("button").disabled = true;
    try {
      const result = await api("documents", { operation: "ocr", id, language: fields.get("language"), query: fields.get("query") });
      if (session === requester && workspaceDocuments() && documentPreview?.id === id && memoryScope() === scope) {
        documentOcr = result;
        render();
      }
    } catch (error) {
      if (session === requester && workspaceDocuments() && documentPreview?.id === id && memoryScope() === scope) {
        if (error.message === "auth") returnToGate();
        else { feedback = errorText(error.message); render(); }
      }
    }
    return;
  }
  if (form.dataset.mediaEdit && page === "studio") {
    if (studioPending) return;
    const fields = new FormData(form);
    const capability = form.dataset.mediaEdit;
    const secondSource = fields.get("secondSource");
    const settings = capability === "image.edit"
      ? { width: Number(fields.get("width")), height: Number(fields.get("height")), crop: fields.has("crop") }
      : { start: Number(fields.get("start")), duration: Number(fields.get("duration")),
        ...(capability === "video.edit" ? { caption: fields.get("caption") ?? "", compose: Boolean(secondSource),
          ...(fields.get("captionFrom") ? { captionFrom: Number(fields.get("captionFrom")) } : {}),
          ...(fields.get("captionUntil") ? { captionUntil: Number(fields.get("captionUntil")) } : {}) }
          : { gain: Number(fields.get("gain")) }) };
    const payload = { operation: "create", capability, format: fields.get("format"), source: fields.get("source"), lang,
      settings, ...(secondSource ? { secondSource } : {}) };
    const signature = JSON.stringify(payload);
    if (studioRequest?.signature !== signature) studioRequest = { signature, id: crypto.randomUUID(), payload };
    form.querySelector("button").disabled = true;
    await updateStudio({ ...payload, requestId: studioRequest.id });
    return;
  }
  if (["studio-create", "studio-media"].includes(form.id) && page === "studio") {
    if (studioPending) return;
    const fields = new FormData(form);
    const media = form.id === "studio-media";
    const providers = studioState?.registry.providers.filter(({ input }) => input === "prompt") ?? [];
    const provider = providers.find(({ revision }) => revision === studioProviderKey) ?? providers[0];
    if (media && !provider) return;
    const payload = {
      operation: "create", capability: media ? provider.capability : "document.report", format: fields.get("format"), lang,
      ...(media ? { provider: provider.id, model: provider.model, prompt: fields.get("prompt") } : { source: fields.get("source") }),
    };
    const signature = JSON.stringify(payload);
    if (studioRequest?.signature !== signature) studioRequest = { signature, id: crypto.randomUUID(), payload };
    form.querySelector("[type=submit]").disabled = true;
    await updateStudio({ ...payload, requestId: studioRequest.id });
    return;
  }
  if (form.id === "auth") {
    feedback = t("برای ورود، پیش‌نمایش سرور را باز کنید.", "Open the server preview to sign in.");
    render();
  }
});
async function updateConnector(operation, connector = "shadverse-workspace") {
  if (connectorBusy) return;
  const requester = session;
  connectorBusy = true;
  try {
    const body = operation && { operation, connector, scope: connector === "mcp" ? "catalog:probe" : "projects:count" };
    const result = await api("integrations", body);
    if (session === requester) connectorState = result;
  } catch (error) {
    if (session !== requester || page !== "monitor") return;
    if (error.message === "auth") {
      returnToGate();
      return;
    }
    if (error.message === "integration_scope" && connectorState) {
      const entry = connectorState.connectors.find(({ id }) => id === connector);
      if (entry) entry.status = "not_granted";
      if (connector === "shadverse-workspace") delete connectorState.projectCount;
    }
    feedback = errorText(error.message);
  } finally {
    if (session === requester) {
      connectorBusy = false;
      if (page === "monitor") render();
    }
  }
}
let projectRevision = 0;
async function updateProjects(name, control) {
  const requester = session;
  const revision = name ? ++projectRevision : projectRevision;
  if (control) control.disabled = true;
  try {
    const result = await api("actions", name ? { action: "project.create", input: { name } } : undefined);
    if (session !== requester || revision !== projectRevision) return;
    if (!name && projectsLoaded && !privateProjects()) return;
    dueReminders = result.dueReminders;
    projects = result.projects.map((project) => project.name);
    projectIds = new Map(result.projects.map((project) => [project.name, project.id]));
    projectsLoaded = true;
    if (name && privateProjects()) {
      activeProject = result.project.name;
      query = "";
    }
  } catch (error) {
    if (session !== requester || !privateProjects()) return;
    if (error.message === "auth") {
      returnToGate();
      return;
    }
    feedback = errorText(error.message);
    render();
    if (name) app.querySelector("#item-name").value = name;
    return;
  }
  if (privateProjects()) {
    const input = app.querySelector("#item-name");
    const draftProject = !name ? input?.value : "";
    const restoreFocus = !name && input === document.activeElement;
    render();
    const next = app.querySelector("#item-name");
    if (next && draftProject) next.value = draftProject;
    if (restoreFocus) next?.focus({ preventScroll: true });
  }
}
async function updateTasks(action, fields) {
  const view = taskView;
  const requester = session;
  if (view.busy) return;
  view.busy = true;
  view.error = "";
  render();
  try {
    const result = action
      ? await api("actions", { action, input: { projectId: view.id, ...fields } })
      : await api("actions?project=" + encodeURIComponent(view.id));
    if (session !== requester || taskView !== view) return;
    view.tasks = result.tasks;
    dueReminders = result.dueReminders;
    if (action === "task.setReminder") {
      view.reminderId = null;
      view.reminderInput = "";
    }
    if (["task.create", "task.rename"].includes(action) && view.input.trim() === fields.title) {
      view.input = "";
      view.editId = null;
    }
  } catch (error) {
    if (session !== requester || taskView !== view) return;
    if (error.message === "auth") {
      returnToGate();
      return;
    }
    view.error = errorText(error.message);
  } finally {
    if (session === requester && taskView === view) {
      view.busy = false;
      if (privateProjects()) render();
    }
  }
}
async function updateWorkflows(body) {
  const requester = session;
  try {
    const result = await api("workflows", body);
    if (session !== requester || !privateProjects()) return;
    workflowState = result;
  } catch (error) {
    if (session !== requester || !privateProjects()) return;
    if (error.message === "auth") returnToGate();
    else feedback = errorText(error.message);
  }
  if (session === requester && privateProjects()) render();
}
async function loadWorkspaceMemory() {
  const requester = session;
  const projectId = memoryScope();
  try {
    const result = await api(memoryPath(projectId, false, true));
    if (session !== requester || !workspaceMemory() || memoryScope() !== projectId ||
        loadedMemoryScope === projectId) return;
    memoryNotes = result.notes;
    memoryContextDays = result.contextDays;
    loadedMemoryScope = projectId;
  } catch (error) {
    if (session !== requester || !workspaceMemory() || memoryScope() !== projectId) return;
    if (error.message === "auth") returnToGate();
    else feedback = errorText(error.message);
  }
  if (session === requester && workspaceMemory()) {
    const field = app.querySelector("#item-name");
    const value = field?.value;
    const focused = field && document.activeElement === field;
    render();
    const next = app.querySelector("#item-name");
    if (next && value !== undefined) next.value = value;
    if (focused) next?.focus();
  }
}
async function changeWorkspaceMemory(body, control) {
  const requester = session;
  const projectId = memoryScope();
  control.disabled = true;
  try {
    const result = await api("memory", { ...body, projectId });
    if (session !== requester || memoryScope() !== projectId) return;
    memoryNotes = result.notes;
    loadedMemoryScope = projectId;
    editingNote = null;
  } catch (error) {
    if (session !== requester || memoryScope() !== projectId) return;
    if (error.message === "auth") returnToGate();
    else {
      feedback = errorText(error.message);
      if (workspaceMemory()) {
        render();
        const field = app.querySelector("#item-name");
        if (body.text && field) field.value = body.text;
      }
      return;
    }
  }
  if (session === requester && workspaceMemory()) render();
}
async function updateDocuments(body) {
  const requester = session;
  const scope = memoryScope();
  const current = () => session === requester && workspaceDocuments() && memoryScope() === scope;
  try {
    if (body?.operation === "view") {
      const result = await api("documents?preview=1&id=" + encodeURIComponent(body.id));
      if (!current()) return;
      documentPreview = { ...result, id: body.id };
      documentAnalysis = null;
      documentOcr = null;
      documentQuestion = "";
      documentSecond = "";
    } else {
      if (body) await api("documents", body.operation === "add" ? { ...body, projectId: scope } : body);
      if (!current()) return;
      const result = await api(scope ? "documents?project=" + encodeURIComponent(scope) : "documents?scope=personal");
      if (!current()) return;
      if (loadedDocumentScope !== scope || ["delete", "move"].includes(body?.operation)) documentPreview = null;
      loadedDocumentScope = scope;
      privateDocuments = result.files;
      if (result.formats) documentFormats = result.formats;
    }
  } catch (error) {
    if (!current()) return;
    if (error.message === "auth") returnToGate();
    else feedback = errorText(error.message);
  }
  if (current()) render();
}
app.addEventListener("click", async (event) => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  let action = control.dataset.action;
  feedback = "";
  if (page === "business" && session && !review && action.startsWith("business-")) return businessUI.click(action);
  if (page === "workspace" && tab === "skills" && session && !review && action.startsWith("personal-"))
    return personalSkillsUI.click(action);
  if (guideActive() && action.startsWith("guide-")) {
    if (authIntent) return;
    const match = /^guide-(try|ask)-([a-zA-Z]+)$/u.exec(action);
    if (!match) return guideUI.click(action);
    const [, kind, id] = match;
    if (!Object.hasOwn(capabilities, id)) return;
    if (kind === "try" && !session && guideUI.authRequired(id)) {
      authIntent = "guide";
      authCapability = id;
      activation = recovery = reveal = false;
      render();
      return;
    }
    if (!session || (kind === "ask" ? !guideUI.canAsk() : !guideUI.actionAvailable(id))) return;
    const { destination, tab: targetTab } = capabilities[id];
    if (kind === "ask") {
      const name = guideUI.copy(id)[0];
      guideDraft = t(`چطور در جارویس از «${name}» استفاده کنم؟`, `How do I use ${name} in JARVIS?`);
      if (!draft) useGuideDraft();
      app.querySelector('nav [data-action="main"]')?.click();
      app.querySelector("#draft")?.focus();
    } else if (targetTab) {
      app.querySelector('nav [data-action="' + routeAction(routeFor("workspace", targetTab)) + '"]')?.click();
      routeHistory();
    } else if (destination && destination !== "guide") {
      app.querySelector(`nav [data-action="${destination}"]`)?.click();
    }
    return;
  }
  if (action === "guide-use-draft" && guideDraft && session?.chatAvailable) {
    useGuideDraft();
    render();
    app.querySelector("#draft")?.focus();
    return;
  }
  if (page === "meetings" && action.startsWith("meeting-")) {
    await meetingUI.click(action);
    return;
  }
  if (page === "studio" && action.startsWith("studio-")) {
    control.disabled = true;
    const jobAction = /^studio-(cancel|retry|delete)-([0-9a-f-]{36})$/u.exec(action);
    const job = jobAction && studioState?.jobs.find(({ id }) => id === jobAction[2]);
    await updateStudio(jobAction ? { operation: jobAction[1], id: jobAction[2],
      ...(jobAction[1] === "retry" && job ? { attempt: job.attempts } : {}) } : undefined);
    return;
  }
  if (page === "guest" && action.startsWith("guest-")) {
    if (authInFlight) return;
    if (action === "guest-dismiss") {
      dismissGuestAuth();
      return;
    }
    if (action === "guest-signin" || action === "guest-continue") {
      authCapability = null;
      authIntent = action === "guest-signin" ? "signin" : guestModule;
      activation = recovery = false;
      reveal = false;
    } else {
      const target = /^guest-(?:view|tile)-([a-z]+)$/u.exec(action)?.[1];
      if (!target || !Object.hasOwn(guestModules(), target)) return;
      guestModule = target;
      drawer = false;
    }
    render();
    if (["guest-view-guide", "guest-tile-guide"].includes(action)) {
      app.querySelector("#guide-title")?.focus();
      void guideUI.refresh();
    }
    return;
  }
  if (authInFlight && ["activation", "recovery", "auth-back", "lang", "review"].includes(action)) return;
  if (action === "routing-load" && session?.chatAvailable && ["main", "voice"].includes(page)) {
    const targetPage = page;
    const requester = session;
    control.disabled = true;
    try {
      const result = await api(requester.customer ? "conversation/routing" : "models");
      if (session === requester) modelChoices = [
        ...(result.routes ?? []).filter((route) => route.eligible && !route.paused),
        ...(result.creatorPaidRoute ? [result.creatorPaidRoute] : []),
      ];
    } catch (error) {
      if (session !== requester) return;
      if (error.message === "auth") returnToGate();
      else chatFeedback = errorText(error.message);
    }
    if (session === requester && page === targetPage) render();
    return;
  }
  if (action === "chat-stop") {
    textRun?.abort();
    return;
  }
  if (page === "admin" && session?.bootstrap && !review && action.startsWith("bootstrap-")) {
    await bootstrapUI.handle(action.slice(10));
    return;
  }
  if (session && !review && action.startsWith("device-")) {
    await deviceUI.handle(action.slice(7), control);
    return;
  }
  if (page === "research" && action.startsWith("research-")) {
    await research.handle(action.slice(9));
    return;
  }
  if (page === "vision" && action.startsWith("vision-")) {
    await vision.handle(action.slice(7));
    return;
  }
  if (page === "main" && session && !review && action.startsWith("intent-")) {
    const operation = action.slice(7);
    const requester = session;
    const prompt = draft.trim();
    const plan = actionPlan;
    if (operation !== "preview" && plan?.prompt !== prompt) return;
    control.disabled = true;
    try {
      let result;
      if (operation === "preview") {
        actionPlan = null;
        result = await api("actions", { action: "intent.preview", input: { message: prompt, projectId: chatScope() } });
      } else if (plan.id) {
        result = await api("actions", { action: "intent." + operation, input: { id: plan.id } });
      }
      if (session !== requester || page !== "main") return;
      if (operation === "preview") {
        if (draft.trim() === prompt) actionPlan = { ...result.plan, prompt };
      } else {
        actionPlan = null;
        if (result?.projects) {
          projects = result.projects.map(({ name }) => name);
          projectIds = new Map(result.projects.map(({ id, name }) => [name, id]));
          activeProject = result.project.name;
        }
        if (operation === "confirm" && result?.status === "completed") {
          if (draft.trim() === prompt) draft = "";
          chatFeedback = t("اقدام انجام شد.", "Action completed.");
        }
      }
    } catch (error) {
      if (session !== requester) return;
      if (error.message === "auth") returnToGate();
      else chatFeedback = errorText(error.message);
    } finally {
      if (control.isConnected) control.disabled = false;
    }
    if (session === requester && page === "main") render();
    return;
  }
  if (action === "chat-retry" && page === "main" && retryMessage === draft.trim())
    return app.querySelector("#conversation")?.requestSubmit();
  if (action.startsWith("thread-") && page === "main" && !sending && !catalogBusy) {
    if (action === "thread-load") return updateConversationCatalog("load");
    if (action === "thread-previous") {
      selectConversation(null);
      render();
      return;
    }
    if (action === "thread-delete") {
      if (currentThread && confirm(t("تاریخچهٔ محلی این گفت‌وگو حذف شود؟", "Delete this conversation’s local history?")))
        await updateConversationCatalog("delete", { id: currentThread.id });
      return;
    }
    const thread = conversationThreads?.find(({ id }) => action === "thread-open-" + id);
    if (thread) {
      selectConversation(thread);
      render();
    }
    return;
  }
  if (action === "conversation-history") {
    await loadConversation(historyBefore, control);
    return;
  }
  if (action === "voice-use-image" && activeVoice() && session?.role === "creator" && voiceTranscript) {
    const text = voiceTranscript;
    app.querySelector('nav [data-action="vision"]')?.click();
    if (page === "vision") {
      vision.input(text);
      render();
      app.querySelector("#vision-question")?.focus();
    }
    return;
  }
  if (action === "voice-edit-transcript" && activeVoice() && voiceTranscript && !voiceRun) {
    if (page === "business") {
      businessDraft = voiceTranscript;
      render();
      app.querySelector("#business-draft")?.focus();
      return;
    }
    guideDraft = voiceTranscript;
    if (!draft) useGuideDraft();
    app.querySelector('nav [data-action="main"]')?.click();
    app.querySelector("#draft")?.focus();
    return;
  }
  if (action === "voice-readiness" && activeVoice() && session && !review && !voiceRun && !audioOpening && !voiceReadiness?.pending) {
    const epoch = voiceEpoch;
    const requester = session;
    voiceReadiness = { pending: true };
    control.disabled = true;
    const [recognition, devices] = await Promise.all([persianRecognitionAvailable(), deviceReadiness()]);
    if (activeVoice() && voiceEpoch === epoch && session === requester) {
      voiceReadiness = { ...devices, recognition, playback: Boolean(localPersianVoice()) };
      render();
      app.querySelector('[data-action="voice-readiness"]')?.focus();
    }
    return;
  }
  if (action === "voice-play-reply" && activeVoice() && voiceReply && !voiceRun && !sending && !session?.voicePaused) {
    const voice = localPersianVoice();
    if (!voice) {
      micState = errorText("speech_playback");
      syncVoice();
      return;
    }
    const controller = new AbortController();
    voiceRun = controller;
    sending = true;
    syncVoice();
    try {
      // A direct tap can start playback on iOS when asynchronous autoplay was blocked.
      await speakPersian(voiceReply, voice, AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]), {
        onStart() { demoState = "speaking"; micState = t("پاسخ جارویس", "JARVIS reply"); syncVoice(); },
      });
    } catch {
      if (!controller.signal.aborted) micState = errorText("speech_playback");
    } finally {
      if (voiceRun === controller) {
        voiceRun = null;
        sending = false;
        demoState = "idle";
        syncVoice();
      }
    }
    return;
  }
  if (action === "voice-browser-recognize" && activeVoice() && voiceKeyboard && !voiceRun) {
    await runPersianTurn(false, null, !voiceConnected() && page !== "business", true);
    return;
  }
  if (action === "voice-dictate" && activeVoice() && !voiceRun) {
    await runPersianTurn(false, null, true);
    return;
  }
  if (action === "voice-retry-transcript" && activeVoice() && (voiceRetry || voiceDraftReady) && voiceConnected()) {
    await runPersianTurn(false, voiceTranscript);
    return;
  }
  if ((action === "mic" && creatorPrimaryVoice()) || (action === "voice-duplex" && activeVoice())) {
    await startNaturalVoice();
    return;
  }
  if (action === "voice-device-turn" && creatorPrimaryVoice() && voiceConnected()) {
    await runPersianTurn();
    return;
  }
  if (action === "voice-device-playback" && activeVoice() && !voiceRun) {
    deviceVoice = !deviceVoice;
    render();
    return;
  }
  if (action === "mic-continuous" && activeVoice() && voiceConnected()) {
    if (!voiceRun) deviceVoice = true;
    await runPersianTurn(true);
    return;
  }
  if (page === "main" && ["codex-draft", "codex-use", "codex-dismiss"].includes(action)) {
    if (action === "codex-draft") {
      const task = (app.querySelector("#draft")?.value ?? "").trim().slice(0, 3500);
      codexDraft = t(
        "هدف\n" + (task || "[هدف دقیق را وارد کنید]") + "\n\nقیود\nرفتار و امنیت موجود را حفظ کن. تغییر را محدود به هدف نگه دار. ابهام‌های مؤثر را روشن کن.\n\nتحویل\nتغییر، آزمون متمرکز و محدودیت‌های باقی‌مانده را گزارش کن.",
        "Goal\n" + (task || "[Enter the precise goal]") + "\n\nConstraints\nPreserve existing behavior and security. Keep the change scoped. Clarify material ambiguities.\n\nDeliverable\nReport the change, focused verification, and remaining limitations.",
      );
    } else {
      if (action === "codex-use") draft = codexDraft;
      codexDraft = "";
    }
    render();
    app.querySelector(action === "codex-draft" ? "#codex-preview" : "#draft")?.focus();
    return;
  }
  if (page === "admin" && session?.sessionAdmin) {
    const section = /^admin-section-(overview|users|plans|codes|models|security|health|audit|reports)$/u.exec(action)?.[1];
    if (section) {
      app.querySelector("#admin-" + section)?.scrollIntoView({ block: "start" });
      return;
    }
    if (action === "admin-report-print" && reportSnapshot?.data) {
      document.body.classList.add("printing-report");
      try { window.print(); }
      finally { document.body.classList.remove("printing-report"); }
      return;
    }
    if (action === "admin-accounts-first" || action === "admin-accounts-next") {
      await refreshAdmin(accountQuery, action === "admin-accounts-next" ? commandCenter.next : "");
      return;
    }
    if (action.startsWith("plan-revoke-")) {
      if (!confirm(t("کد این طرح باطل شود؟", "Revoke this plan code?"))) return;
      control.disabled = true;
      await changeAdmin({ operation: "plan_revoke", ref: action.slice(12) });
      return;
    }
  }
  if (action.startsWith("registration-") && page === "admin" && session?.sessionAdmin) {
    issuedInvite = "";
    if (action === "registration-hide") return render();
    const ref = /^registration-revoke-([a-f0-9]{24})$/u.exec(action)?.[1];
    if (action !== "registration-issue" && !ref) return;
    if (ref && !confirm(t("این کد ثبت‌نام لغو شود؟", "Revoke this registration code?"))) return;
    const requester = session;
    control.disabled = true;
    try {
      const { code, ...result } = await api("admin", ref
        ? { operation: "registration_revoke", ref } : { operation: "registration_issue" });
      if (page !== "admin" || session !== requester) return;
      registration = result;
      issuedInvite = code ?? "";
    } catch (error) {
      if (page !== "admin" || session !== requester) return;
      if (error.message === "auth") return returnToGate();
      feedback = errorText(error.message);
    }
    render();
    return;
  }
  const guardAction = /^guardian-(pause|resume|suspend|restore|revoke)-([a-zA-Z0-9_.-]+)$/u.exec(action);
  if (guardAction && page === "admin" && session?.sessionAdmin) {
    const [, operation, target] = guardAction;
    if (!confirm(target === "all"
          ? t("استنتاج، اقدامات دستگاه، ضبط، استودیو و بازبینی مهارت متوقف شوند؟",
            "Pause inference, device actions, meeting recording, Studio and skill review?")
          : operation === "revoke" ? t("این حساب برای همیشه باطل شود؟", "Permanently revoke this account?")
          : t("این تغییر دسترسی اعمال شود؟", "Apply this access change?"))) return;
    const requester = session;
    control.disabled = true;
    try {
      const result = await api("guardian", { operation, target });
      const updated = ["pause", "resume"].includes(operation) ? await api("session") : null;
      if (page !== "admin" || session !== requester) return;
      guardianState = result;
      await loadCommandCenter();
      if (page !== "admin" || session !== requester) return;
      if (updated) Object.assign(requester, updated);
      if (["inference", "all"].includes(target) && adminHealth) {
        adminHealth.inference = operation === "pause" ? "paused"
          : modelRegistry?.status === "unconfigured" ? "legacy"
            : modelRegistry?.routes?.some((route) => route.eligible && !route.paused && route.languages.includes("fa")) ? "configured" : "closed";
      }
      if (["skill_review", "all"].includes(target)) skillReviews = null;
    } catch (error) {
      if (page !== "admin" || session !== requester) return;
      if (error.message === "auth") returnToGate();
      else feedback = errorText(error.message);
    }
    render();
    return;
  }
  if (action.startsWith("revoke-member-") && page === "admin" && session?.sessionAdmin) {
    const member = action.slice("revoke-member-".length);
    if (!confirm(t("همهٔ نشست‌های فعال این عضو باطل شوند؟", "Revoke all active sessions for this member?"))) return;
    const requester = session;
    control.disabled = true;
    try {
      const result = await api("admin", { operation: "revoke_member_sessions", member });
      if (page !== "admin" || session !== requester) return;
      revocations = result.revocations;
      feedback = result.count
        ? t("نشست‌های فعال باطل شدند.", "Active sessions revoked.")
        : t("این عضو نشست فعالی ندارد.", "This member has no active sessions.");
    } catch (error) {
      if (page !== "admin" || session !== requester) return;
      if (error.message === "auth") returnToGate();
      else feedback = errorText(error.message);
    }
    render();
    return;
  }
  if ((action.startsWith("skill-review-") || action.startsWith("skill-revoke-")) && page === "admin" && session?.skillsAdmin) {
    const revoke = action.startsWith("skill-revoke-");
    const id = action.slice(revoke ? "skill-revoke-".length : "skill-review-".length);
    const skill = skillInventory?.skills?.find((entry) => entry.id === id);
    if (!revoke && (!skill?.digest || !confirm(t("این نسخه برای بازبینی با دسترسی خواندن فضای کار ثبت شود؟", "Record review of this exact revision with owned workspace read permission?")))) return;
    const requester = session;
    control.disabled = true;
    try {
      const result = await api("skills/review", revoke ? { operation: "revoke", skill: id } : {
        operation: "review", skill: id, version: skill.version, digest: skill.digest, permissions: ["workspace.read_owned"],
      });
      if (page === "admin" && session === requester) skillReviews = result;
    } catch (error) {
      if (page === "admin" && session === requester)
        feedback = t("بازبینی مهارت ثبت نشد.", "Skill review could not be recorded.");
    }
    if (page === "admin" && session === requester) render();
    return;
  }
  if (action === "skills-load" && page === "admin" && session?.skillsAdmin) {
    const requester = session;
    control.disabled = true;
    try {
      const [inventory, reviews] = await Promise.all([api("skills"), api("skills/review")]);
      if (session !== requester || page !== "admin") return;
      skillInventory = inventory;
      skillReviews = reviews;
    } catch (error) {
      if (session !== requester || page !== "admin") return;
      skillInventory = null;
      if (error.message === "auth") returnToGate();
      else feedback = errorText(error.message);
    }
    render();
    return;
  }
  if (action === "nabeghe-web-smoke" && page === "admin" && session?.modelAdmin &&
      modelRegistry?.smoke?.state === "armed") {
    if (!confirm(t("همین یک درخواست پولی به نبغه ارسال شود؟", "Send this one paid request to Nabeghe?"))) return;
    const requester = session;
    control.disabled = true;
    try {
      const { result, reply } = await api("models", { operation: "nabeghe_web_smoke", confirm: true });
      if (session === requester && page === "admin") modelRegistry.smoke = { ...result, reply };
    } catch (error) {
      if (session === requester && page === "admin") {
        feedback = errorText(error.message);
        const latest = await api("models").catch(() => null);
        if (latest && session === requester && page === "admin") modelRegistry = latest;
      }
    }
    if (session === requester && page === "admin") render();
    return;
  }
  const modelAction = /^model-(pause|resume)-([a-z0-9-]+)$/.exec(action);
  const providerAction = /^provider-(pause|resume)-([a-z0-9_.-]+)$/iu.exec(action);
  if ((modelAction || providerAction || ["model-probe", "paid-stop"].includes(action)) && page === "admin" && session?.modelAdmin) {
    const requester = session;
    control.disabled = true;
    try {
      const command = action === "paid-stop" ? { operation: "paid_stop" }
        : action === "model-probe" ? { operation: "probe" }
        : providerAction ? { operation: "provider_pause", provider: providerAction[2], paused: providerAction[1] === "pause" }
          : { id: modelAction[2], paused: modelAction[1] === "pause" };
      const registry = await api("models", command);
      if (page !== "admin" || session !== requester) return;
      if (action === "model-probe") {
        providerDiagnostic = registry.diagnostic;
        render();
        return;
      }
      modelRegistry = registry;
      if (action === "paid-stop") { routingChoice = null; modelChoices = null; }
      const updated = await api("session");
      if (page === "admin" && session === requester) {
        Object.assign(requester, updated);
        if (adminHealth && adminHealth.inference !== "paused") adminHealth.inference =
          registry.routes?.some((route) => route.eligible && !route.paused && route.languages.includes("fa")) ? "configured" : "closed";
      }
    } catch (err) {
      if (page === "admin" && session === requester) feedback = errorText(err.message);
    }
    if (page === "admin" && session === requester) render();
    return;
  }
  if (action === "reveal") {
    const input = app.querySelector("[name=password]");
    reveal = !reveal;
    control.setAttribute("aria-pressed", String(reveal));
    input.type = reveal ? "text" : "password";
    return;
  }
  if (action.startsWith("prompt-") && Object.hasOwn(starters(), action.slice(7))) {
    const input = app.querySelector("#draft");
    const suggestion = starters()[action.slice(7)][1];
    rankedMemory = null;
    app.querySelector("#ranked-context")?.remove();
    draft = draft ? draft + "\n" + suggestion : suggestion;
    input.value = draft;
    input.focus();
    input.setSelectionRange(draft.length, draft.length);
    return;
  }
  if (action === "save-draft") {
    if (draft.trim()) {
      savedDrafts.push({ name: draft, project: activeProject });
      feedback = t("پیش‌نویس در این نشست ذخیره شد.", "Draft saved in this session.");
    } else feedback = t("ابتدا متن پیام را بنویسید.", "Write a message first.");
    render();
    return;
  }
  if (workspaceDocuments() && action === "document-ocr-download" && documentOcr?.sourceId === documentPreview?.id) {
    downloadArtifact(documentOcr.passages.map(({ label, text }) => label + "\n" + text).join("\n\n"),
      "text/plain;charset=utf-8", "jarvis-ocr.txt");
    return;
  }
  if (workspaceDocuments() && documentPreview && ["document-analyze", "document-vision"].includes(action)) {
    const requester = session;
    const preview = documentPreview;
    control.disabled = true;
    try {
      if (action === "document-analyze") {
        const other = documentSecond;
        const question = documentQuestion.trim();
        const { result } = await api("documents", {
          operation: "analyze", ids: other ? [preview.id, other] : [preview.id], question,
        });
        if (session === requester && workspaceDocuments() && documentPreview === preview) {
          documentAnalysis = result;
          render();
        }
      } else if (session.role === "creator" && preview.image) {
        const response = await fetch("/api/documents?id=" + encodeURIComponent(preview.id));
        if (!response.ok) throw Error(response.status === 401 ? "auth" : "file_missing");
        const bytes = await response.blob();
        if (session === requester && workspaceDocuments() && documentPreview === preview) {
          const extension = preview.name.split(".").at(-1).toLowerCase();
          page = "vision";
          routeHistory();
          render();
          await vision.choose(new File([bytes], preview.name, { type: "image/" + (extension === "jpg" ? "jpeg" : extension) }));
        }
      }
    } catch (error) {
      if (session === requester) {
        if (error.message === "auth") returnToGate();
        else {
          feedback = errorText(error.message);
          if (workspaceDocuments()) render();
        }
      }
    } finally {
      if (control.isConnected) control.disabled = false;
    }
    return;
  }
  if (page === "workspace" && session && !review && action === "workspace-search-clear") {
    workspaceSearch = null;
    render();
    return;
  }
  if (page === "workspace" && session && !review && action.startsWith("workspace-result-")) {
    const row = workspaceSearch?.results?.[Number(action.slice("workspace-result-".length))];
    if (!row || (row.kind === "conversation" && sending)) return;
    activeProject = row.project ?? "";
    query = "";
    if (row.kind === "meeting") {
      page = "meetings";
      routeHistory();
      render();
      await meetingUI.load({ id: row.id });
    } else if (row.kind === "research") {
      page = "research";
      routeHistory();
      render();
      await research.loadProjects();
    } else if (row.kind === "conversation") {
      page = "main";
      selectConversation({ id: row.id, title: row.title, projectId: row.projectId });
      routeHistory();
      render();
    } else if (row.kind === "file") {
      tab = "files";
      routeHistory();
      render();
      if (loadedDocumentScope !== memoryScope()) await updateDocuments();
      if (workspaceDocuments() && memoryScope() === row.projectId) await updateDocuments({ operation: "view", id: row.id });
    } else if (row.kind === "note") {
      tab = "memory";
      routeHistory();
      render();
      await loadWorkspaceMemory();
    } else {
      tab = "projects";
      taskView = { id: row.projectId, name: row.project, tasks: [], busy: false, error: "", input: "", reminderId: null, reminderInput: "" };
      await updateTasks();
    }
    return;
  }
  if (workspaceDocuments() && action.startsWith("document-")) {
    if (action === "document-move" && documentPreview) {
      control.disabled = true;
      await updateDocuments({ operation: "move", id: documentPreview.id,
        projectId: app.querySelector("#document-destination").value || null });
      return;
    }
    if (action === "document-upload") {
      app.querySelector("#private-document").click();
      return;
    }
    const operation = /^document-(view|delete)-([a-f0-9-]{36})$/.exec(action);
    if (!operation) return;
    if (operation[1] === "view" || confirm(t("این فایل حذف شود؟", "Delete this file?"))) {
      control.disabled = true;
      await updateDocuments({ operation: operation[1], id: operation[2] });
    }
    return;
  }
  if (action.startsWith("draft-export-") && page === "workspace" && tab === "history") {
    const item = workspaceItems()[Number(action.slice("draft-export-".length))];
    if (item) downloadArtifact(draftDocument(item.name, lang), "text/html;charset=utf-8", "jarvis-draft.html");
    return;
  }
  if (action === "memory-csv" && workspaceMemory() && visibleNotes().length) {
    downloadArtifact(notesCsv(visibleNotes(), lang), "text/csv;charset=utf-8", "jarvis-notes.csv");
    return;
  }
  if (page === "main" && action.startsWith("context-skill-") && rankedMemory?.recommendations) {
    const selected = rankedMemory.recommendations.find(({ id }) => id === action.slice(14));
    if (!selected) return;
    page = "workspace";
    tab = "skills";
    routeHistory();
    render();
    await personalSkillsUI.click("personal-open-" + selected.id);
    await personalSkillsUI.load();
    return;
  }
  if (page === "main" && action === "memory-rank" && session && !review) {
    const message = draft.trim();
    if (!message) {
      app.querySelector("#draft")?.focus();
      return;
    }
    const requester = session;
    const scope = { projectId: chatScope(), ...(currentThread ? { threadId: currentThread.id } : {}),
      includeHistory: includeEarlierQuestions, includeBootstrap };
    rankedMemory = null;
    control.disabled = true;
    try {
      const { context, recommendations } = await api("memory/context", { message, ...scope });
      if (session !== requester || page !== "main" || draft.trim() !== message ||
          includeEarlierQuestions !== scope.includeHistory || includeBootstrap !== scope.includeBootstrap ||
          chatScope() !== scope.projectId || currentThread?.id !== scope.threadId) return;
      rankedMemory = { message, scope, context, recommendations };
      chatFeedback = context.length || recommendations?.length ? "" : t("مورد مرتبطی پیدا نشد.", "No relevant memory found.");
    } catch (error) {
      if (session !== requester) return;
      if (error.message === "auth") returnToGate();
      chatFeedback = errorText(error.message);
    } finally {
      if (control.isConnected) control.disabled = false;
    }
    if (session === requester && page === "main") render();
    return;
  }
  if (action === "memory-unrank") {
    rankedMemory = null;
    render();
    return;
  }
  if (action === "memory-unselect") {
    selectedMemory = null;
    render();
    return;
  }
  if (workspaceMemory() && action.startsWith("memory-")) {
    if (action === "memory-import") return app.querySelector("#memory-import-file")?.click();
    if (action === "memory-cancel") {
      editingNote = null;
      render();
      return;
    }
    const noteAction = /^memory-(edit|delete|share)-([a-f0-9-]{36})$/.exec(action);
    const note = visibleNotes().find((item) => item.id === noteAction?.[2]);
    if (!note) return;
    if (noteAction[1] === "share" && session.chatAvailable) {
      if (currentThread && currentThread.projectId !== memoryScope()) selectConversation(null);
      rankedMemory = null;
      selectedMemory = { text: note.text, ref: { id: note.id, updated: note.updated, projectId: memoryScope() } };
      page = "main";
      routeHistory();
      render();
      app.querySelector("#draft")?.focus();
    } else if (noteAction[1] === "edit") {
      editingNote = note.id;
      render();
      app.querySelector("#item-name").focus();
    } else if (noteAction[1] === "delete" && confirm(t("این یادداشت حذف شود؟", "Delete this note?"))) {
      await changeWorkspaceMemory({ operation: "delete", id: note.id }, control);
    }
    return;
  }
  if (privateProjects() && action.startsWith("workflow-followup-") && taskView) {
    const task = taskView.tasks.find(({ id }) => id === action.slice("workflow-followup-".length));
    if (!task || task.completed !== null) return;
    workflowTask = { id: task.id, title: task.title, projectId: taskView.id };
    if (workflowState) render();
    else await updateWorkflows();
    app.querySelector("#workflow-due")?.focus();
    return;
  }
  if (privateProjects() && action === "workflow-open") {
    control.disabled = true;
    await updateWorkflows();
    return;
  }
  if (privateProjects() && workflowState && action.startsWith("workflow-")) {
    const operation = action.slice(9);
    let body;
    if (operation === "reset") {
      workflowTask = null;
      render();
      return;
    }
    if (operation === "schedule") {
      const date = new Date(app.querySelector("#workflow-due").value).getTime();
      if (!Number.isSafeInteger(date)) {
        feedback = errorText("workflow_invalid");
        app.querySelector(".notice").textContent = feedback;
        return;
      }
      body = { operation, projectId: workflowTask?.projectId ?? app.querySelector("#workflow-project").value,
        taskId: workflowTask?.id ?? null, notify: app.querySelector("#workflow-notify")?.checked ?? true,
        cadence: app.querySelector("#workflow-cadence").value, due: date };
    } else if (operation === "pause") body = { operation, paused: !workflowState.paused };
    else if (operation === "clear") {
      if (!confirm(t("سوابق پایان‌یافته و اعلان‌های دیده‌شده پاک شوند؟", "Clear finished workflow records and acknowledged notices?"))) return;
      body = { operation: "clearCompleted" };
    } else if (operation.startsWith("ack-")) body = { operation: "acknowledge", id: operation.slice(4) };
    else if (operation.startsWith("cancel-")) body = { operation: "cancel", id: operation.slice(7) };
    else if (operation !== "refresh") return;
    control.disabled = true;
    await updateWorkflows(body);
    if (control.isConnected) control.disabled = false;
    return;
  }
  if (privateProjects() && action.startsWith("project-tasks-")) {
    const name = workspaceItems()[Number(action.slice("project-tasks-".length))]?.name;
    const id = projectIds.get(name);
    if (id && taskView?.id !== id) {
      taskView = { id, name, tasks: [], busy: false, error: "", input: "", reminderId: null, reminderInput: "" };
      await updateTasks();
    }
    return;
  }
  if (privateProjects() && action.startsWith("reminder-ack-")) {
    const reminder = dueReminders.find(({ id }) => id === action.slice("reminder-ack-".length));
    if (!reminder) return;
    const requester = session;
    control.disabled = true;
    try {
      const result = await api("actions", {
        action: "task.acknowledgeReminder",
        input: { projectId: reminder.projectId, taskId: reminder.id, due: reminder.due },
      });
      if (session === requester) dueReminders = result.dueReminders;
    } catch (error) {
      if (session !== requester) return;
      if (error.message === "auth") returnToGate();
      else {
        feedback = errorText(error.message);
        if (error.message === "reminder_missing")
          dueReminders = dueReminders.filter((item) => item !== reminder);
      }
    }
    if (session === requester && privateProjects()) render();
    return;
  }
  if (privateProjects() && taskView) {
    if (action === "tasks-close") {
      taskView = null;
      render();
      return;
    }
    if (action === "reminder-close") {
      taskView.reminderId = null;
      render();
      return;
    }
    if (action === "reminder-save" && taskView.reminderId) {
      const due = new Date(taskView.reminderInput).getTime();
      if (!Number.isSafeInteger(due)) {
        taskView.error = errorText("reminder_invalid");
        render();
      } else await updateTasks("task.setReminder", { taskId: taskView.reminderId, due });
      return;
    }
    const reminderAction = /^reminder-(edit|cancel)-([a-f0-9-]{36})$/.exec(action);
    if (reminderAction) {
      const task = taskView.tasks.find(({ id }) => id === reminderAction[2]);
      if (!task) return;
      if (reminderAction[1] === "cancel") {
        await updateTasks("task.setReminder", { taskId: task.id, due: null });
      } else {
        taskView.reminderId = task.id;
        taskView.reminderInput = "";
        render();
        app.querySelector("#reminder-due")?.focus();
      }
      return;
    }
    if (action.startsWith("task-edit-")) {
      const task = taskView.tasks.find(({ id }) => id === action.slice("task-edit-".length));
      taskView.editId = task?.id ?? null;
      taskView.input = task?.title ?? "";
      render();
      app.querySelector("#task-title")?.focus();
      return;
    }
    if (action === "task-add") {
      const title = taskView.input.trim();
      if (title) await updateTasks(taskView.editId ? "task.rename" : "task.create",
        taskView.editId ? { taskId: taskView.editId, title } : { title });
      return;
    }
    if (action.startsWith("task-toggle-")) {
      const task = taskView.tasks.find(({ id }) => id === action.slice("task-toggle-".length));
      if (task) await updateTasks("task.setCompleted", { taskId: task.id, completed: task.completed === null });
      return;
    }
  }
  if (page === "monitor" && session && !review && /^mcp-(grant|probe|revoke)$/u.test(action)) {
    control.disabled = true;
    await updateConnector(action.slice(4), "mcp");
    return;
  }
  if (page === "monitor" && session && !review && action.startsWith("connector-")) {
    control.disabled = true;
    await updateConnector(action.slice("connector-".length));
    if (control.isConnected) control.disabled = false;
    return;
  }
  if (action === "add-item") {
    const name = app.querySelector("#item-name").value.trim();
    if (!name) return;
    if (workspaceMemory()) {
      await changeWorkspaceMemory({ operation: editingNote ? "edit" : "add",
        id: editingNote, text: name, kind: app.querySelector("#memory-kind").value,
        contextAllowed: app.querySelector("#memory-eligible").checked }, control);
      return;
    }
    if (privateProjects()) {
      await updateProjects(name, control);
      return;
    }
    if (tab === "projects") {
      if (!projects.includes(name)) projects.push(name);
      activeProject = name;
    } else notes.push({ name, project: activeProject });
    query = "";
    render();
    return;
  }
  if (privateProjects() && taskView && action === "task-project-chat" && !sending) {
    activeProject = taskView.name;
    page = "main";
    routeHistory();
    render();
    if (!conversationThreads) await updateConversationCatalog("search", { query: "" });
    app.querySelector("#thread-create input")?.focus();
    return;
  }
  if (action === "pick-file") {
    app.querySelector("#workspace-file").click();
    return;
  }
  if (action.startsWith("open-item-")) {
    const item = workspaceItems()[Number(action.slice(10))];
    if (!item) return;
    if (tab === "projects") {
      activeProject = item.name;
      tab = "files";
    } else {
      draft = item.name;
      page = "main";
    }
    query = "";
    routeHistory();
    render();
    if (workspaceDocuments() && loadedDocumentScope !== memoryScope()) void updateDocuments();
    return;
  }
  if (session && ["assistant-chat", "assistant-models"].includes(action)) {
    if (page !== "main") {
      app.querySelector('nav [data-action="main"]')?.click();
      routeHistory();
    }
    if (drawer) {
      drawer = false;
      render();
    }
    const destination = action === "assistant-models" && session?.chatAvailable
      ? "#conversation :is([data-action=routing-load], #routing-mode)" : "#draft";
    app.querySelector(destination)?.focus();
    if (action === "assistant-models" && !session?.chatAvailable)
      app.querySelector("#assistant-chat .status")?.scrollIntoView({ block: "center" });
    return;
  }
  if (page === "main" && ["studio-video", "studio-audio"].includes(action)) {
    studioFocus = action === "studio-video" ? "video" : "audio";
    action = "studio";
  }
  if (action === "attach") {
    app.querySelector("#file")?.click();
    return;
  }
  if (review && activeVoice() && action.startsWith("demo-") && Object.hasOwn(voiceStates, action.slice(5))) {
    stopAudio();
    micState = t("نمایش حرکت بدون ورودی صوتی", "Motion demonstration without audio input");
    demoState = action.slice(5);
    syncVoice();
    app.querySelector('[data-action="' + action + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (action === "activation") {
    activation = true;
    recovery = false;
    reveal = false;
  } else if (action === "recovery" || action === "auth-back") {
    recovery = action === "recovery";
    activation = reveal = false;
  } else if (action === "lang") lang = lang === "fa" ? "en" : "fa";
  else if (action === "review" && canPreview) {
    review = true;
    page = location.hash === "#voice" ? "voice" : "main";
  } else if (action === "menu") drawer = !drawer;
  else if (action === "logout") {
    meetingUI.leave();
    textRun?.abort();
    if (page === "vision") vision.close();
    if (page === "research") research.close();
    try {
      if (session) await api("logout", {});
    } catch (err) {
      if (err.message !== "auth") {
        feedback = errorText(err.message);
        render();
        return;
      }
    }
    stopAudio();
    clearWorkspace();
    page = entryPage;
    if (!standalone) history.replaceState(null, "", entryPage === "login" ? "/login" : guideEntry ? "/guide" : "/");

    authIntent = authCapability = null;
    activation = recovery = false;
    reveal = false;
    session = null;
    review = false;
    drawer = false;
    draft = "";
    files = [];
    users = null;
    micState = "";
    demoState = "idle";
    reveal = false;
  } else if (activeVoice() && action === "mic" && (voiceRun || voiceConnected() || page === "business") && !review) {
    await runPersianTurn();
    return;
  } else if (activeVoice() && (action === "mic" || (action === "sample" && review))) {
    if (audioOpening) return;
    const stopping = signal.mode === action;
    stopAudio();
    if (stopping) {
      demoState = "idle";
      micState = t("صدا متوقف شد.", "Audio stopped.");
      syncVoice();
      return;
    }
    const epoch = voiceEpoch;
    audioOpening = true;
    syncVoice();
    control.disabled = true;
    try {
      const [opened] = await Promise.all([signal.start(action),
        !review && action === "mic" ? api("voice/admission") : null]);
      if (opened && epoch === voiceEpoch && activeVoice()) {
        demoState = action === "mic" ? "listening" : "speaking";
        micState =
          action === "mic"
            ? t(
                "ورودی زندهٔ میکروفون؛ پردازش فقط در مرورگر",
                "Live microphone input, processed in this browser",
              )
            : t(
                review ? "پخش نمونهٔ ضبط‌شده؛ حرکت هماهنگ با صدا" : "پخش نمونهٔ ضبط‌شده",
                review ? "Prerecorded sample, motion driven by playback" : "Prerecorded sample",
              );
      }
    } catch (error) {
      if (epoch === voiceEpoch) {
        signal.stop();
        demoState = error.message === "feature_paused" ? "paused" : "error";
        micState = errorText(["feature_paused", "speech_audio"].includes(error.message) ? error.message :
          ["NotAllowedError", "SecurityError"].includes(error.name) ? "speech_permission" : "speech_mic");
      }
    } finally {
      audioOpening = false;
      control.disabled = false;
      if (activeVoice()) syncVoice();
    }
    return;
  } else if (workspaceTab(action)) {
    stopAudio();
    query = "";
    tab = workspaceTab(action);
    page = "workspace";
    drawer = false;
  } else if (action.startsWith("remove-")) files.splice(Number(action.slice(7)), 1);
  else if (["month", "year"].includes(action)) period = action;
  else if (action === "workspace" || (knownRoute(action) && !routes[action].tab)) {
    if (!canOpenRoute(action, session, review)) return;
    if (action === "workspace") tab = routes.workspace.tab;
    stopAudio();
    demoState = "idle";
    micState = "";
    if ((page === "business") !== (action === "business")) {
      voiceTranscript = voiceReply = "";
      voiceRetry = voiceDraftReady = false;
    }
    page = action;
    if (page === "voice" && !review && !voiceConnected())
      demoState = session?.chatConnection === "paused" ? "paused" : "disconnected";
    drawer = false;
    users = null;
    registration = adminHealth = commandCenter = reportSnapshot = null;
    accountQuery = accountAfter = "";
    issuedInvite = "";
    revocations = [];
    guardianState = null;
    skillInventory = null;
    skillReviews = null;
    modelRegistry = providerDiagnostic = null;
    if (page === "plans" && session?.role === "member") {
      const requester = session;
      try {
        const { membership } = await api("subscription");
        if (session === requester && page === "plans") {
          if (requester.customer) requester.entitlement = membership;
          else requester.membership = membership;
        }
      } catch (error) {
        if (session !== requester) return;
        if (error.message === "auth") returnToGate();
        else feedback = errorText(error.message);
      }
    }
    if (page === "admin" && !review) {
      try {
        const requester = session;
        const [, registry, security] = await Promise.all([
          loadCommandCenter(),
          requester.modelAdmin ? api("models") : null,
          requester.sessionAdmin ? api("guardian") : null,
        ]);
        if (page !== "admin" || session !== requester) return;
        modelRegistry = registry;
        guardianState = security;
      } catch (err) {
        users = null;
        feedback = errorText(err.message);
      }
    }
  }
  render();
  if (action === "menu") {
    const rail = app.querySelector("#product-navigation");
    if (drawer && rail) {
      rail.scrollTop = 0;
      rail.querySelector(".drawerclose")?.focus({ preventScroll: true });
    } else app.querySelector(".mobilemenu")?.focus({ preventScroll: true });
  }
  if (event.isTrusted && session && (action === page || workspaceTab(action))) {
    routeHistory();
    if (control.closest("#product-navigation")) {
      app.querySelector("#product-content")?.focus({ preventScroll: true });
      scrollTo(0, 0);
    }
  }
  if (action === "guide") {
    app.querySelector("#guide-title")?.focus();
    void guideUI.refresh();
  }
  if (action === "logout" && guideActive()) void guideUI.refresh();
  if (page === "main" && action === "main" && session && !historyLoaded) void loadConversation();
  if (action === "business") void businessUI.load();
  if (action === "monitor" && session && !review) void updateConnector();
  if (action === "studio" && session) {
    const media = studioFocus;
    studioFocus = null;
    void updateStudio().then(() => {
      if (page !== "studio" || !media) return;
      const editor = app.querySelector('form[data-media-edit^="' + media + '"]');
      if (editor) editor.closest("details").open = true;
      (editor?.querySelector("select") ?? app.querySelector(".pagetitle h1"))?.scrollIntoView({ block: "center" });
    });
  }
  if (action === "main") {
    if (control.closest(".voice-stage")) app.querySelector("#draft")?.focus();
    else if (event.isTrusted) scrollTo(0, 0);
  }
  if (action === "research" && session) void research.loadProjects();
  if (action === "meetings" && meetingsAllowed())
    void meetingUI.load();
  if (privateProjects() && (!projectsLoaded || ["workspace", "tab-projects"].includes(action))) void updateProjects();
  if (page === "workspace" && tab === "skills") void personalSkillsUI.load();
  if (workspaceMemory() && loadedMemoryScope !== memoryScope()) void loadWorkspaceMemory();
  if (workspaceDocuments() && loadedDocumentScope !== memoryScope()) void updateDocuments();
});
app.addEventListener("input", (event) => {
  if (event.target.id === "guide-search") return guideUI.change(event.target.id, event.target.value);
  if (event.target.id === "business-draft") {
    businessDraft = event.target.value;
    app.querySelector("#business-command button[type=submit]").disabled =
      sending || !businessDraft.trim() || !(session?.chatAvailable || businessIntent(businessDraft));
  }
  if (event.target.id === "draft") {
    draft = event.target.value;
    const send = app.querySelector("#conversation button[type=submit]");
    if (send) send.disabled = sending || !(session?.chatAvailable || (!review && session && (adaptiveIntent(draft) || businessIntent(draft))));
    if (draft.trim() !== retryMessage) {
      retryMessage = null;
      app.querySelector('[data-action="chat-retry"]')?.remove();
    }
    if (actionPlan) {
      const old = actionPlan;
      actionPlan = null;
      app.querySelector("#draft-action")?.remove();
      if (old.id) void api("actions", { action: "intent.cancel", input: { id: old.id } }).catch(() => {});
    }
    if (rankedMemory) {
      rankedMemory = null;
      app.querySelector("#ranked-context")?.remove();
      app.querySelector("#skill-suggestions")?.remove();
    }
  }
  if (event.target.id === "document-question") documentQuestion = event.target.value;
  if (event.target.id === "bootstrap-json") bootstrapUI.input(event.target.value);
  if (event.target.id === "research-query") research.input(event.target.value);
  if (event.target.id === "vision-question") vision.input(event.target.value);
  if (event.target.id === "task-title" && taskView) taskView.input = event.target.value;
  if (event.target.id === "reminder-due" && taskView) taskView.reminderInput = event.target.value;
  if (event.target.id === "search") {
    query = event.target.value;
    app.querySelector("#results").innerHTML = listItems();
  }
});
app.addEventListener("change", async (event) => {
  if (event.target.id === "memory-context-days" && workspaceMemory()) {
    const requester = session;
    const select = event.target;
    select.disabled = true;
    try {
      const result = await api("memory", { operation: "context-window", days: select.value ? Number(select.value) : null });
      if (session !== requester) return;
      memoryContextDays = result.contextDays;
      rankedMemory = null;
    } catch (error) {
      if (session !== requester) return;
      if (error.message === "auth") returnToGate();
      else feedback = errorText(error.message);
    }
    if (session === requester && workspaceMemory()) render();
    return;
  }
  if (event.target.id === "memory-import-file" && workspaceMemory()) {
    const file = event.target.files[0];
    if (!file) return;
    const owner = session, project = memoryScope();
    const control = app.querySelector('[data-action="memory-import"]');
    if (!control || control.disabled) return;
    control.disabled = true;
    try {
      if (file.size > 256 * 1024 || !file.size) throw Error("memory_import");
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw Error("memory_import"); }
      if (session !== owner || !workspaceMemory() || memoryScope() !== project) return;
      if (!Array.isArray(data?.notes)) throw Error("memory_import");
      if (!confirm(t(`تعداد ${data.notes.length} یادداشت در دامنهٔ انتخابی به‌صورت خصوصی وارد شود؟`,
        `Import ${data.notes.length} notes into the selected scope as private notes?`))) return;
      await changeWorkspaceMemory({ operation: "import", notes: data.notes.map(({ text, kind } = {}) => ({ text, kind })) }, control);
    } catch {
      if (session === owner && workspaceMemory() && memoryScope() === project) {
        feedback = errorText("memory_import");
        render();
      }
    } finally {
      if (control.isConnected) control.disabled = false;
      event.target.value = "";
    }
    return;
  }
  if (event.target.id === "research-project") return research.selectProject(event.target.value);
  if (event.target.id === "studio-job-view" && page === "studio") {
    studioAssetsOnly = event.target.value === "assets";
    render();
    app.querySelector("#studio-job-view")?.focus();
    return;
  }
  if (event.target.id === "studio-provider" && page === "studio") {
    studioProviderKey = event.target.value;
    render();
    return;
  }
  if (event.target.id === "guide-filter") return guideUI.change(event.target.id, event.target.value);
  if (event.target.id === "routing-mode" && modelChoices?.length) {
    const strategy = event.target.value;
    routingChoice = strategy === "manual" ? { strategy, routeId: modelChoices[0].id }
      : strategy === "free-first" ? null : { strategy };
    render();
    return;
  }
  if (event.target.id === "routing-route" && routingChoice?.strategy === "manual") {
    routingChoice = { strategy: "manual", routeId: event.target.value };
    return;
  }
  if (event.target.id === "bootstrap-file") return bootstrapUI.import(event.target.files[0]);
  if (event.target.id === "memory-bootstrap") {
    includeBootstrap = event.target.checked;
    rankedMemory = null;
    app.querySelector("#ranked-context")?.remove();
    return;
  }
  if (event.target.id === "memory-earlier") {
    includeEarlierQuestions = event.target.checked;
    rankedMemory = null;
    app.querySelector("#ranked-context")?.remove();
    return;
  }
  if (event.target.id === "document-compare") documentSecond = event.target.value;
  if (event.target.id === "vision-file") return vision.choose(event.target.files[0]);
  if (event.target.id === "vision-facing") return vision.facing(event.target.value);
  if (event.target.id === "vision-device") return vision.device(event.target.value);
  if (event.target.id === "vision-thread") return vision.link(event.target.checked);
  if (event.target.id === "private-document" && workspaceDocuments()) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size < 1 || file.size > 1024 * 1024) {
      feedback = errorText("file_invalid");
      render();
      return;
    }
    const requester = session;
    const scope = memoryScope();
    const reader = new FileReader();
    reader.onload = () => {
      if (session === requester && workspaceDocuments() && memoryScope() === scope) {
        void updateDocuments({ operation: "add", name: file.name, content: reader.result.split(",")[1] });
      }
    };
    reader.onerror = () => {
      if (session === requester && workspaceDocuments() && memoryScope() === scope) {
        feedback = errorText("file_invalid");
        render();
      }
    };
    reader.readAsDataURL(file);
    return;
  }
  if (event.target.id === "project-filter") {
    activeProject = event.target.value;
    workspaceSearch = null;
    editingNote = null;
    documentPreview = null;
    render();
    if (workspaceMemory() && loadedMemoryScope !== memoryScope()) void loadWorkspaceMemory();
    if (workspaceDocuments() && loadedDocumentScope !== memoryScope()) void updateDocuments();
    return;
  }
  if (event.target.id === "workspace-file") {
    const epoch = workspaceEpoch,
      project = activeProject;
    for (const f of Array.from(event.target.files)) {
      let url = null;
      if (
        ["image/png", "image/jpeg", "image/webp"].includes(f.type) &&
        f.size <= 12 * 1024 * 1024
      ) {
        try {
          const bitmap = await createImageBitmap(f, {
            resizeWidth: 160,
            resizeHeight: 160,
            resizeQuality: "medium",
          });
          const thumb = document.createElement("canvas");
          thumb.width = thumb.height = 160;
          thumb.getContext("2d").drawImage(bitmap, 0, 0);
          bitmap.close();
          url = thumb.toDataURL("image/webp");
        } catch {}
      }
      if (epoch !== workspaceEpoch) return;
      resources.push({ name: f.name, project, url });
    }
    render();
    return;
  }
  if (event.target.id === "file") {
    files.push(...event.target.files);
    render();
  }
});
const drawerViewport = window.visualViewport;
function syncDrawerViewport() {
  if (drawerViewport) document.documentElement.style.setProperty("--product-viewport", drawerViewport.height + "px");
}
drawerViewport?.addEventListener("resize", syncDrawerViewport);
syncDrawerViewport();
document.addEventListener("keydown", (event) => {
  if (drawer && event.key === "Tab") {
    const controls = [...app.querySelectorAll("#product-navigation :is(button:not(:disabled), summary)")].filter(item => item.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  if (event.key === "Escape" && drawer) {
    drawer = false;
    render();
    app.querySelector(".mobilemenu")?.focus();
  }
});
function useGuideDraft() {
  draft = guideDraft;
  guideDraft = "";
  const old = actionPlan;
  actionPlan = rankedMemory = null;
  if (old?.id) void api("actions", { action: "intent.cancel", input: { id: old.id } }).catch(() => {});
}
function showSession(user) {
  if (session) return;
  const destination = authCapability ? "guide" : guestModules()[authIntent]?.destination ?? resumeDestination() ?? (guideEntry ? "guide" : "main");
  const capability = authCapability ?? resumeCapability;
  clearWorkspace();
  session = user;
  review = false;
  authIntent = null;
  authCapability = null;
  activation = recovery = false;
  reveal = false;
  drawer = false;
  feedback = "";
  const allowed = canOpenRoute(destination, user);
  page = allowed ? (routes[destination].tab ? "workspace" : destination) : "main";
  if (!allowed) feedback = t("این بخش در حساب شما در دسترس نیست.", "This section is unavailable to your account.");
  if (page === "workspace") tab = routes[destination].tab;
  routeHistory(true);
  if (page === "guide" && capability) guideUI.select(capability);
  render();
  if (page === "guide") {
    app.querySelector(capability ? "#guide-detail-title" : "#guide-title")?.focus();
    void guideUI.refresh();
  }
  if (privateProjects()) void updateProjects();
  else if (workspaceMemory()) void loadWorkspaceMemory();
  else if (workspaceDocuments()) void updateDocuments();
  else if (page === "workspace" && tab === "skills") { void updateProjects(); void personalSkillsUI.load(); }
  else if (page === "admin") app.querySelector('nav [data-action="admin"]')?.click();
  else if (page === "business") void businessUI.load();
  else if (page === "studio") void updateStudio();
  else if (page === "research") void research.loadProjects();
  else if (page === "meetings" && meetingsAllowed())
    void meetingUI.load();
  else if (page === "main") void loadConversation();
}
if (!standalone && gateResult) {
  feedback = gateResult === "recovered" ? t("رمز تغییر کرد و نشست‌های قبلی پایان یافتند. دوباره وارد شوید.",
    "Password changed and existing sessions revoked. Sign in again.") : gateResult === "activated"
    ? t("حساب فعال شد. اکنون وارد شوید.", "Account activated. Sign in to continue.")
    : errorText(gateResult);
  const current = new URL(location.href);
  current.searchParams.delete("result");
  current.searchParams.delete("flow");
  history.replaceState(null, "", current);
}
if (standalone && location.hash === "#voice") {
  review = true;
  page = "voice";
}
if (!standalone && location.pathname !== "/review")
  api("session")
    .then(showSession)
    .catch(() => {});
render();
if (guideEntry) void guideUI.refresh();

if (!standalone && window.isSecureContext && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {});

function startIntroduction() {
  if (standalone || location.pathname !== "/" || entryParams.size || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    if (sessionStorage.getItem("jarvis.introduction") === "shown") return;
    sessionStorage.setItem("jarvis.introduction", "shown");
  } catch {}
  const layer = document.createElement("div");
  layer.className = "intro-layer";
  layer.innerHTML = `<div>${emblem()}<strong class="en">SHADVERSE JARVIS</strong>
    <button type="button" class="outline">${t("رد کردن معرفی", "Skip introduction")}</button></div>`;
  const close = () => { clearTimeout(timer); layer.remove(); };
  const timer = setTimeout(close, 2800);
  layer.querySelector("button").addEventListener("click", close);
  layer.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
  document.body.prepend(layer);
}
startIntroduction();

function suspendAudio() {
  meetingUI.leave();
  if (page === "vision") {
    vision.close();
    render();
  }
  stopAudio();
  if (activeVoice()) {
    demoState = "paused";
    voiceReply = "";
    voiceRetry = voiceDraftReady = false;
    micState = t("صدا با خروج از تب متوقف شد.", "Voice stopped when you left the tab.");
    syncVoice();
  }
}
window.addEventListener("pagehide", () => {
  suspendAudio();
  app.querySelector("#auth")?.reset();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
window.addEventListener("popstate", async (event) => {
  if (!session || review) return;
  const requester = session;
  const view = event.state?.jarvisView;
  if (!knownRoute(view)) return;
  stopAudio();
  textRun?.abort();
  try {
    const current = await api("session");
    if (requester !== session || history.state?.jarvisView !== view) return;
    Object.assign(requester, current);
    if (!canOpenRoute(view, requester)) {
      app.querySelector('nav [data-action="main"]')?.click();
      routeHistory(true);
      return;
    }
    app.querySelector('nav [data-action="' + routeAction(view) + '"]')?.click();
    scrollTo(0, 0);
  } catch (error) {
    if (requester === session && error.message === "auth") returnToGate();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspendAudio();
});

app.addEventListener("pointerover", (event) => {
  const pane = event.target.closest?.(".glass,.surface");
  if (
    !pane ||
    pane.contains(event.relatedTarget) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const bounds = pane.getBoundingClientRect();
  pane.style.setProperty(
    "--key-x",
    Math.round((100 * (event.clientX - bounds.left)) / bounds.width) + "%",
  );
});
