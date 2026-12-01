const locale = "fa-IR";
let active = false;

export function microphoneAvailable() {
  return globalThis.isSecureContext && typeof globalThis.navigator?.mediaDevices?.getUserMedia === "function";
}

const recognitionAPI = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

export function voiceCapabilities() {
  const agent = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/u.test(agent) ||
    (/Mac/u.test(navigator.platform ?? "") && navigator.maxTouchPoints > 1);
  const android = /Android/u.test(agent);
  const installed = navigator.standalone === true || globalThis.matchMedia?.("(display-mode: standalone)").matches;
  const Speech = recognitionAPI();
  return { platform: ios ? (installed ? "ios-pwa" : "ios") : android ? "android" : "desktop",
    recognition: typeof Speech === "function", localProbe: typeof Speech?.available === "function" };
}

// Request permission on the tap and release the probe stream before SpeechRecognition
// opens its own input. WebKit can fail or mute recognition with two active audio inputs.
export async function authorizeMicrophone(signal) {
  signal.throwIfAborted();
  if (!microphoneAvailable()) throw Error("speech_mic");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    signal.throwIfAborted();
    if (!stream.getAudioTracks().length) throw Error("speech_mic");
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(error?.name))
      throw Error("speech_permission");
    throw Error("speech_mic");
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
  }
}

async function localRecognizer() {
  const Speech = recognitionAPI();
  if (typeof Speech?.available !== "function") return null;
  try {
    const speech = new Speech();
    if ("processLocally" in speech &&
      await Speech.available({ langs: [locale], processLocally: true }) === "available") return speech;
  } catch {
    // Some browsers define the interface but disable local recognition for this origin.
  }
  return null;
}

export async function persianRecognitionAvailable(signal = AbortSignal.timeout(3000)) {
  if (!microphoneAvailable() || signal.aborted) return false;
  return Boolean(await availableBeforeAbort(signal).catch(() => null));
}

function availableBeforeAbort(signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const canceled = () => reject(signal.reason);
    signal.addEventListener("abort", canceled, { once: true });
    localRecognizer().then(resolve, reject).finally(() => signal.removeEventListener("abort", canceled));
  });
}

export async function recognizePersian(signal, onSpeechEnd, { browserSpeech = false } = {}) {
  signal.throwIfAborted();
  if (!microphoneAvailable()) throw Error("speech_mic");
  if (active) throw Error("speech_busy");
  active = true;
  try {
    const Speech = recognitionAPI();
    // An on-device probe can be absent or fail on Safari. Only use the browser's
    // normal speech service after explicit consent for this voice session.
    const local = typeof Speech?.available === "function"
      ? await availableBeforeAbort(AbortSignal.any([signal, AbortSignal.timeout(1500)])).catch(() => null) : null;
    signal.throwIfAborted();
    const speech = local ?? (browserSpeech && typeof Speech === "function" ? new Speech() : null);
    if (!speech) throw Error("speech_local");
    speech.lang = locale;
    if ("processLocally" in speech) speech.processLocally = Boolean(local);
    speech.continuous = false;
    speech.interimResults = false;
    return await new Promise((resolve, reject) => {
      function finish(error, text) {
        signal.removeEventListener("abort", cancel);
        speech.onresult = speech.onerror = speech.onend = speech.onspeechend = null;
        if (error) reject(error);
        else resolve(text);
      }
      function stop() {
        try { speech.abort(); } catch { /* A stopped recognizer may already be closed. */ }
      }
      function cancel() {
        finish(signal.reason);
        stop();
      }
      speech.onspeechend = () => {
        speech.onspeechend = null;
        onSpeechEnd?.();
        try { speech.stop(); } catch { /* The recognizer may already be finalizing. */ }
      };
      speech.onresult = (event) => {
        const text = Array.from(event.results)
          .filter((result) => result.isFinal)
          .map((result) => result[0].transcript)
          .join(" ").trim();
        if (text) {
          finish(null, text);
          stop();
        }
      };
      speech.onerror = ({ error }) => {
        finish(Error({
          "not-allowed": "speech_permission", "service-not-allowed": "speech_permission",
          "audio-capture": "speech_mic", "language-not-supported": "speech_local",
          network: "speech_service",
        }[error] ?? "speech_empty"));
        stop();
      };
      speech.onend = () => finish(Error("speech_empty"));
      signal.addEventListener("abort", cancel, { once: true });
      try { speech.start(); }
      catch (error) {
        finish(Error(error?.name === "NotAllowedError" ? "speech_permission" : "speech_local"));
        stop();
      }
    });
  } finally {
    active = false;
  }
}

const isPersianVoice = (voice) => voice?.localService === true && /^fa(?:-|$)/iu.test(voice.lang);
export function localPersianVoice() {
  return globalThis.speechSynthesis?.getVoices?.()?.find(isPersianVoice);
}

export function awaitPersianVoice(signal) {
  const synthesis = globalThis.speechSynthesis;
  const voice = localPersianVoice();
  if (voice || signal.aborted || !synthesis?.addEventListener) return Promise.resolve(voice);
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      synthesis.removeEventListener("voiceschanged", changed);
      signal.removeEventListener("abort", finish);
      resolve(signal.aborted ? undefined : localPersianVoice());
    };
    const changed = () => { if (localPersianVoice()) finish(); };
    const timer = setTimeout(finish, 600);
    synthesis.addEventListener("voiceschanged", changed);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function speakPersian(text, voice, signal, { onStart, onCancel } = {}) {
  signal.throwIfAborted();
  if (!isPersianVoice(voice) || typeof globalThis.SpeechSynthesisUtterance !== "function")
    throw Error("speech_playback");
  if (active) throw Error("speech_busy");
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  active = true;
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        finish(Error("speech_playback"));
        speechSynthesis.cancel();
      }, 2500);
      function finish(error) {
        clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
        utterance.onend = utterance.onerror = utterance.onstart = null;
        if (error) reject(error);
        else resolve();
      }
      function cancel() {
        finish(signal.reason);
        speechSynthesis.cancel();
        onCancel?.();
      }
      utterance.onstart = () => { clearTimeout(timeout); onStart?.(); };
      utterance.onend = () => finish();
      utterance.onerror = () => finish(Error("speech_playback"));
      signal.addEventListener("abort", cancel, { once: true });
      try { speechSynthesis.speak(utterance); }
      catch { finish(Error("speech_playback")); }
    });
  } finally {
    active = false;
  }
}

async function capturePermission(name, signal = AbortSignal.timeout(1500)) {
  if (signal.aborted || typeof navigator.permissions?.query !== "function") return "unknown";
  return new Promise((resolve) => {
    const unavailable = () => resolve("unknown");
    signal.addEventListener("abort", unavailable, { once: true });
    Promise.resolve().then(() => navigator.permissions.query({ name })).then(({ state }) => {
      resolve(["granted", "prompt", "denied"].includes(state) ? state : "unknown");
    }, unavailable).finally(() => signal.removeEventListener("abort", unavailable));
  });
}

export async function deviceReadiness() {
  const microphone = microphoneAvailable();
  const camera = microphone;
  const screen = globalThis.isSecureContext &&
    typeof globalThis.navigator?.mediaDevices?.getDisplayMedia === "function";
  const [permission, cameraPermission] = microphone
    ? await Promise.all([capturePermission("microphone"), capturePermission("camera")])
    : ["unknown", "unknown"];
  return { capture: microphone, permission, camera, cameraPermission, screen: Boolean(screen) };
}
