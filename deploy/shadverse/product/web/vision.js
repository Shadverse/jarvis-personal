import { decodeVisionFile, validateVisionFile } from "./vision-file.js";
import { localPersianVoice, microphoneAvailable, recognizePersian, speakPersian } from "./identity/persian-speech.js";

const maxFileBytes = 20_000_000;
const defaults = { imageSide: 768, imageBytes: 2_500_000, sessionMs: 300_000, reuse: false };
const supportedFiles = ["image/png", "image/jpeg", "image/webp"];
const states = {
  idle: ["منبع تصویری انتخاب نشده است", "No image source selected"],
  selected: ["قاب برای بررسی انتخاب شده است", "Frame selected for review"],
  opening: ["در انتظار دسترسی و نخستین قاب", "Waiting for access and the first frame"],
  camera: ["دوربین فعال", "Camera active"],
  screen: ["اشتراک صفحه فعال", "Screen sharing active"],
  capturing: ["در حال گرفتن تصویر", "Capturing"],
  listening: ["در حال شنیدن فارسی", "Listening in Persian"],
  analyzing: ["در حال تحلیل تصویر", "Analyzing image"],
  speaking: ["در حال پخش پاسخ", "Speaking"],
  interrupted: ["متوقف شد", "Stopped"],
  error: ["خطا", "Error"],
};
const errors = {
  NotAllowedError: ["دسترسی داده نشد.", "Permission was denied."],
  NotFoundError: ["دوربین پیدا نشد.", "No camera was found."],
  AbortError: ["گرفتن تصویر متوقف شد.", "Capture was interrupted."],
  NotReadableError: [
    "دوربین یا صفحه در دسترس نیست یا مشغول است.",
    "The camera or screen is unavailable or in use.",
  ],
  OverconstrainedError: ["دوربین انتخاب‌شده در دسترس نیست.", "The selected camera is unavailable."],
  vision_frame: ["هنوز قابی از پیش‌نمایش دریافت نشده است.", "The preview has not received a video frame yet."],
  vision_playback: ["پیش‌نمایش پخش نشد. دوباره تلاش کنید یا فایل تصویری انتخاب کنید.", "The preview could not play. Retry or choose an image file."],
  unsupported: [
    "از مرورگر امن و سازگار استفاده کنید یا تصویر بارگذاری کنید.",
    "Use a supported secure browser or upload an image.",
  ],
  vision_image: [
    "تصویر معتبر و با اندازهٔ مجاز انتخاب کنید.",
    "Choose a valid image within the size limit.",
  ],
  vision_unavailable: ["تحلیل زنده هنوز فعال نیست.", "Live analysis is unavailable."],
  vision_context: [
    "مهلت تصویر پایان یافته است. دوباره تصویر را برای تحلیل بفرستید.",
    "The visual context expired. Resend the selected image to start a new context.",
  ],
  vision_canceled: ["تحلیل لغو شد.", "Analysis was canceled."],
  vision_failed: ["مدل پاسخی نداد.", "The model did not return an answer."],
  speech_local: [
    "بازشناسی فارسی روی دستگاه در دسترس نیست. پرسش را بنویسید.",
    "On-device Persian recognition is unavailable. Type your question.",
  ],
  speech_permission: ["مجوز میکروفون داده نشد.", "Microphone permission was denied."],
  speech_mic: ["میکروفون در دسترس نیست. پرسش را بنویسید.", "Microphone unavailable. Type your question."],
  speech_busy: ["نوبت صوتی دیگری فعال است.", "Another voice operation is running."],
  feature_paused: ["تحلیل با توقف اضطراری متوقف شد.", "Analysis was paused by the emergency stop."],
  conversation_missing: ["گفت‌وگوی انتخاب‌شده دیگر در دسترس نیست.", "The selected conversation is no longer available."],
  route_quota: ["سهمیهٔ مسیر برای امروز کافی نیست.", "The route’s daily request allowance is exhausted."],
  speech_empty: [
    "گفتاری تشخیص داده نشد. دوباره تلاش کنید یا بنویسید.",
    "No speech detected. Try again or type your question.",
  ],
  speech_playback: [
    "پخش فارسی در دسترس نیست. پاسخ را بخوانید.",
    "Persian playback is unavailable. Read the answer.",
  ],
  token_budget: ["سهمیهٔ توکن کافی نیست.", "The token budget is exhausted."],
  no_model: [
    "مسیر رایگان سازگار در دسترس نیست.",
    "No compatible approved free route is available.",
  ],
  busy: ["یک تحلیل در حال اجراست.", "An analysis is already running."],
  limit: ["سقف درخواست‌های تصویری پر شده است.", "The vision request limit was reached."],
  auth: ["دوباره وارد شوید.", "Sign in again."],
};

function stopTracks(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function normalize(source, width, height, limits, rotate = false) {
  if (!width || !height) throw Error("vision_image");
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, limits.imageSide / Math.max(width, height));
  while (true) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    canvas.width = rotate ? h : w;
    canvas.height = rotate ? w : h;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw Error("vision_image");
    if (rotate) {
      context.translate(h, 0);
      context.rotate(Math.PI / 2);
    }
    context.drawImage(source, 0, 0, w, h);
    const data = canvas.toDataURL("image/png").split(",")[1];
    if (data && (data.length / 4) * 3 - (data.match(/=+$/u)?.[0].length ?? 0) <= limits.imageBytes)
      return data;
    if (Math.max(w, h) <= 64) throw Error("vision_image");
    scale *= 0.75;
  }
}

export function createVisionUI({ root, api, render, active, limits, t, safe, button, onAuth, selectedConversation, onCompletedTurn }) {
  let stream = null,
    source = null,
    mediaEpoch = 0,
    frame = null,
    context = null,
    question = "",
    partial = "",
    linkedThread = null,
    cameras = [],
    cameraId = "",
    grantedFacing = "";
  let camera = "environment",
    state = "idle",
    feedback = "",
    turns = [],
    timer = null;
  let request = null,
    opening = false,
    contextVersion = 0;

  function update() {
    if (active()) render();
  }
  function status(next, error) {
    state = next;
    feedback = error ? t(...(errors[error] ?? errors.vision_failed)) : "";
    update();
  }
  function stopMedia() {
    mediaEpoch++;
    opening = false;
    stopTracks(stream);
    stream = null;
    source = null;
    grantedFacing = "";
  }
  function clearContext() {
    contextVersion++;
    const previous = context;
    context = null;
    turns = [];
    partial = "";
    if (previous && limits()) void api("vision", { clear: true, context: previous }).catch(() => {});
  }
  function close() {
    clearContext();
    request?.abort();
    request = null;
    stopMedia();
    clearTimeout(timer);
    timer = null;
    frame = null;
    question = "";
    linkedThread = null;
    cameraId = "";
    cameras = [];
    feedback = "";
    state = "idle";
  }
  function setTimer() {
    if (timer !== null) return;
    timer = setTimeout(
      () => {
        close();
        status("interrupted");
      },
      (limits() ?? defaults).sessionMs,
    );
  }
  function sync() {
    const video = root.querySelector("#vision-video");
    if (!video || !stream || video.srcObject === stream) return;
    const current = stream;
    video.srcObject = current;
    const capture = root.querySelector('[data-action="vision-frame"]');
    const statusElement = root.querySelector("#vision-status");
    const ready = () => {
      if (capture?.isConnected && stream === current)
        capture.disabled = !video.videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || Boolean(request);
    };
    video.addEventListener("loadeddata", ready, { once: true });
    video.addEventListener("playing", ready, { once: true });
    video.addEventListener("resize", ready);
    ready();
    void video.play().catch(() => {
      if (statusElement?.isConnected && stream === current) {
        stopMedia();
        status("error", "vision_playback");
      }
    });
  }
  function view() {
    const allowed = Boolean(limits());
    const running = request !== null;
    const streaming = Boolean(stream);
    const loadingFrame = state === "capturing";
    const blocked = running || opening || loadingFrame;
    const media = navigator.mediaDevices;
    const hasCamera = isSecureContext && typeof media?.getUserMedia === "function";
    const hasMic = microphoneAvailable();
    const thread = selectedConversation?.();
    const hasScreen = isSecureContext && typeof media?.getDisplayMedia === "function";
    return `<section class="surface stack" aria-labelledby="vision-title" data-vision-state="${state}">
      <h1 id="vision-title">${t("بینایی جارویس", "JARVIS Vision")}</h1>
      <p class="sub">${t("یک تصویر را پیش‌نمایش کنید و سپس برای تحلیل بفرستید.", "Preview a frame, then submit it explicitly for analysis.")}</p>
      ${allowed ? `<p>${t("مسیر تحلیل تنظیم شده است؛ پذیرش زنده در انتظار است.", "Analysis route configured; live acceptance is pending.")}</p>`
        : `<p>${t("تحلیل زنده در دسترس نیست. می‌توانید پیش‌نمایش محلی یا بارگذاری فایل را امتحان کنید.", "Live analysis is unavailable. You can try local preview or an image upload.")}</p>`}
      ${!hasCamera || !hasScreen ? `<p class="sub">${!hasCamera
        ? t("دسترسی به دوربین در این مرورگر در دسترس نیست.", "Camera access is unavailable in this browser.") : ""}
        ${!hasScreen ? t("اشتراک صفحه در دسترس نیست؛ می‌توانید نماگرفت بارگذاری کنید.", "Screen sharing is unavailable; you can upload a screenshot.") : ""}</p>` : ""}
      <div class="vision-preview-stage">${streaming || frame ? "" : `<p>${t("برای پیش‌نمایش، دوربین را باز کنید یا یک تصویر انتخاب کنید.", "Open the camera or choose an image to preview.")}</p>`}
      ${streaming ? '<video id="vision-video" class="vision-media" autoplay muted playsinline></video>' : ""}
      ${frame ? `<img class="vision-media" src="data:image/png;base64,${frame}" alt="${t("پیش‌نمایش تصویر انتخاب‌شده", "Selected image preview")}">` : ""}
      </div>
      <div class="controls">
        <label>${t("دوربین", "Camera")} <select id="vision-facing" ${blocked || !hasCamera ? "disabled" : ""}>
          <option value="environment" ${camera === "environment" ? "selected" : ""}>${t("پشت", "Rear")}</option>
          <option value="user" ${camera === "user" ? "selected" : ""}>${t("جلو", "Front")}</option>
        </select></label>
        ${cameras.length > 1 ? `<label>${t("وب‌کم", "Webcam")} <select id="vision-device"${blocked ? " disabled" : ""}>
          <option value="">${t("انتخاب بر اساس جهت", "Choose by facing preference")}</option>
          ${cameras.map(({ deviceId, label }, index) => `<option value="${safe(deviceId)}"${cameraId === deviceId ? " selected" : ""}>${safe(label || t("دوربین", "Camera") + " " + (index + 1))}</option>`).join("")}
        </select></label>` : ""}
        ${button("vision-camera", t("بازکردن دوربین", "Open camera"), "outline", blocked || !hasCamera)}
        ${button("vision-screen", t("اشتراک صفحه", "Share screen"), "outline", blocked || !hasScreen)}
        ${button("vision-upload", t("انتخاب تصویر یا نماگرفت", "Choose image or screenshot"), "outline", blocked)}
        <input id="vision-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        ${streaming ? button("vision-frame", frame ? t("گرفتن دوباره", "Retake frame") : t("گرفتن تصویر", "Capture frame"), "outline", true) : ""}
        ${source === "camera" && !blocked ? button("vision-camera-off", t("بستن دوربین", "Close camera")) : ""}
        ${streaming || opening || running || loadingFrame ? button("vision-stop", t("توقف", "Stop")) : ""}
      </div>
      ${grantedFacing ? `<p class="sub">${grantedFacing === "user" ? t("نمای فعال از دوربین جلو است.", "The active preview uses the front camera.") : t("نمای فعال از دوربین پشت است.", "The active preview uses the rear camera.")}</p>` : ""}
      ${
        frame
          ? `<div class="controls">${button("vision-rotate", t("چرخاندن", "Rotate"), "outline", blocked)}
        ${button("vision-clear", t("پاک‌کردن تصویر و زمینه", "Clear image and context"))}</div>`
          : ""
      }
      <label class="field"><textarea id="vision-question" rows="3" maxlength="4000" dir="auto" aria-label="${t("پرسش دربارهٔ تصویر", "Question about the image")}">${safe(question)}</textarea></label>
      ${frame && allowed ? `<p class="sub">${t("با انتخاب ارسال، فقط قاب پیش‌نمایش‌شده برای مسیر تصویری محدود ارسال می‌شود. در حالت پیوسته همین قاب برای نوبت‌های بعدی هم مجاز است.", "Choosing Send authorizes only the selected preview for the restricted vision route. Continuous mode authorizes the same frame for subsequent turns.")}</p>
        ${thread ? `<label><input type="checkbox" id="vision-thread" ${linkedThread === thread.id ? "checked" : ""} ${blocked ? "disabled" : ""}>
          ${t("ذخیرهٔ متن کامل‌شده در گفت‌وگو", "Save completed text in conversation")} · <bdi>${safe(thread.title)}</bdi></label>` : ""}
        ${!hasMic ? `<p class="sub">${t(...errors.speech_mic)}</p>` : ""}` : ""}
      <div class="controls">
        ${button("vision-ask", t("ارسال قاب برای تحلیل", "Send the frame for analysis"), "outline", !frame || !allowed || blocked)}
        ${button("vision-speak", t("پرسش فارسی و ارسال قاب", "Ask in Persian and send frame"), "outline", !frame || !allowed || blocked || !hasMic)}
        ${button("vision-continuous", t("گفت‌وگوی پیوسته با همین قاب", "Continuous voice with this frame"), "outline", !frame || !allowed || blocked || !hasMic)}
      </div>
      <p id="vision-partial" dir="auto"${partial ? "" : " hidden"}>${safe(partial)}</p>
      <p id="vision-status" role="status">${t(...states[state])}${feedback ? " · " + safe(feedback) : ""}</p>
      ${
        turns.length
          ? `<ol class="thread">${turns
              .map(
                ({ message, reply }) =>
                  `<li class="turn human"><p dir="auto">${safe(message)}</p></li><li class="turn assistant"><p dir="auto">${safe(reply)}</p></li>`,
              )
              .join("")}</ol>`
          : ""
      }
    </section>`;
  }
  async function start(kind) {
    stopMedia();
    const epoch = mediaEpoch;
    const media = navigator.mediaDevices;
    if (!isSecureContext || !(kind === "screen" ? media?.getDisplayMedia : media?.getUserMedia)) {
      status("error", "unsupported");
      return;
    }
    opening = true;
    status("opening");
    try {
      const next =
        kind === "screen"
          ? await media.getDisplayMedia({ video: true, audio: false })
          : await media.getUserMedia({
              video: {
                ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: { ideal: camera } }),
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
      if (epoch !== mediaEpoch || !active()) {
        stopTracks(next);
        return;
      }
      const track = next.getVideoTracks()[0];
      if (!track) {
        stopTracks(next);
        throw Error("NotFoundError");
      }
      opening = false;
      stream = next;
      source = kind;
      const facing = track.getSettings?.().facingMode;
      if (kind === "camera" && ["user", "environment"].includes(facing)) grantedFacing = facing;
      if (kind === "camera" && typeof media.enumerateDevices === "function") {
        void media.enumerateDevices().then((devices) => {
          if (epoch !== mediaEpoch || !active()) return;
          cameras = devices.filter(({ kind, deviceId }) => kind === "videoinput" && deviceId).slice(0, 12);
          update();
        }).catch(() => {});
      }
      setTimer();
      track.addEventListener(
        "ended",
        () => {
          if (epoch === mediaEpoch) {
            close();
            status("interrupted");
          }
        },
        { once: true },
      );
      status(kind);
    } catch (error) {
      if (epoch === mediaEpoch && active()) {
        opening = false;
        status("error", error.name === "Error" ? error.message : error.name);
      }
    }
  }
  function useFrame(value) {
    clearContext();
    frame = value;
    linkedThread = null;
    setTimer();
    status(source ?? "selected");
  }
  async function choose(file) {
    if (!file || request) return;
    if (!supportedFiles.includes(file.type) || file.size < 1 || file.size > maxFileBytes) {
      status("error", "vision_image");
      return;
    }
    const version = ++contextVersion;
    status("capturing");
    try {
      await validateVisionFile(file);
      if (!active() || version !== contextVersion) return;
      const image = await decodeVisionFile(file);
      try {
        if (active() && version === contextVersion)
          useFrame(normalize(image, image.naturalWidth ?? image.width, image.naturalHeight ?? image.height, limits() ?? defaults));
      } finally {
        image.close?.();
      }
    } catch {
      if (active() && version === contextVersion) status("error", "vision_image");
    }
  }
  async function analyze(mode) {
    const policy = limits();
    if (!frame || !policy || request) return;
    const initial = question.trim();
    if (mode === "text" && !initial) {
      root.querySelector("#vision-question")?.focus();
      return;
    }
    const controller = new AbortController();
    request = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(policy.sessionMs)]);
    setTimer();
    try {
      do {
        let message = initial;
        if (mode !== "text") {
          status("listening");
          const listening = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
          message = (await recognizePersian(listening)).slice(0, 4000).trim();
        }
        signal.throwIfAborted();
        partial = "";
        status("analyzing");
        const data = await api(
          "vision",
          {
            message, stream: true,
            ...(linkedThread ? { threadId: linkedThread } : {}),
            ...(context ? { context } : {}),
            ...(!context || !policy.reuse ? { image: frame } : {}),
          },
          signal,
          (text) => {
            if (signal.aborted || request !== controller || !active()) return;
            partial += text;
            const output = root.querySelector("#vision-partial");
            if (output) { output.textContent = partial; output.hidden = false; }
          },
        );
        signal.throwIfAborted();
        partial = "";
        context = data.context;
        if (data.turn) onCompletedTurn?.(data.turn);
        turns = [...turns, { message, reply: data.reply }].slice(-12);
        question = "";
        if (mode === "text") break;
        const voice = localPersianVoice();
        if (!voice) throw Error("speech_playback");
        status("speaking");
        await speakPersian(data.reply, voice, signal);
      } while (mode === "continuous" && !signal.aborted);
      status(source ?? "selected");
    } catch (error) {
      if (request !== controller) return;
      if (error.message === "auth") {
        onAuth();
        return;
      }
      partial = "";
      if (error.message === "vision_context") context = null;
      status("error", error.name === "TimeoutError" ? "speech_empty" : error.message);
    } finally {
      if (request === controller) {
        request = null;
        update();
      }
    }
  }
  async function handle(action) {
    if (action === "camera" || action === "screen") return start(action);
    if (action === "camera-off") {
      stopMedia();
      status(frame ? "selected" : "idle");
      return;
    }
    if (action === "upload") root.querySelector("#vision-file")?.click();
    if (action === "stop" || action === "clear") {
      close();
      status("interrupted");
    }
    if (action === "frame" && stream) {
      const video = root.querySelector("#vision-video");
      if (!video?.videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        status("error", "vision_frame");
        return;
      }
      // Snapshot before render replaces the video element.
      state = "capturing";
      root.querySelector("[data-vision-state]")?.setAttribute("data-vision-state", state);
      try {
        const captured = normalize(
          video,
          video.videoWidth,
          video.videoHeight,
          limits() ?? defaults,
        );
        if (source === "screen") stopMedia();
        useFrame(captured);
      } catch {
        status("error", "vision_image");
      }
    }
    if (action === "rotate" && frame && !request) {
      const epoch = ++contextVersion;
      status("capturing");
      const image = new Image();
      image.src = "data:image/png;base64," + frame;
      try {
        await image.decode();
        if (epoch === contextVersion && active())
          useFrame(
            normalize(image, image.naturalWidth, image.naturalHeight, limits() ?? defaults, true),
          );
      } catch {
        if (epoch === contextVersion && active()) status("error", "vision_image");
      }
    }
    if (action === "ask") await analyze("text");
    if (action === "speak") await analyze("voice");
    if (action === "continuous") await analyze("continuous");
  }
  return {
    view,
    sync,
    close,
    handle,
    choose,
    input(value) {
      question = value;
    },
    async facing(value) {
      camera = value === "user" ? "user" : "environment";
      cameraId = "";
      if (source === "camera") await start("camera");
    },
    async device(id) {
      if (id && !cameras.some(({ deviceId }) => deviceId === id)) return;
      cameraId = id;
      if (source === "camera") await start("camera");
    },
    link(checked) {
      if (!request) {
        clearContext();
        linkedThread = checked ? selectedConversation?.()?.id ?? null : null;
        update();
      }
    },
  };
}
