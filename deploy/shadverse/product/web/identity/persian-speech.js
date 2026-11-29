const locale = "fa-IR";
let active = false;

export function microphoneAvailable() {
  return globalThis.isSecureContext && typeof globalThis.navigator?.mediaDevices?.getUserMedia === "function";
}

async function localRecognizer() {
  const Speech = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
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
  return new Promise((resolve, reject) => {
    const canceled = () => reject(signal.reason);
    signal.addEventListener("abort", canceled, { once: true });
    localRecognizer().then(resolve, reject).finally(() => signal.removeEventListener("abort", canceled));
  });
}

export async function recognizePersian(signal, onSpeechEnd) {
  signal.throwIfAborted();
  if (!microphoneAvailable()) throw Error("speech_mic");
  if (active) throw Error("speech_busy");
  active = true;
  try {
    const speech = await availableBeforeAbort(signal);
    signal.throwIfAborted();
    if (!speech) throw Error("speech_local");
    speech.lang = locale;
    speech.processLocally = true;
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
          network: "speech_local",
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
  return globalThis.speechSynthesis?.getVoices().find(isPersianVoice);
}

export async function speakPersian(text, voice, signal, { onStart, onCancel } = {}) {
  signal.throwIfAborted();
  if (!isPersianVoice(voice)) throw Error("speech_playback");
  if (active) throw Error("speech_busy");
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  active = true;
  try {
    await new Promise((resolve, reject) => {
      function finish(error) {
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
      utterance.onstart = () => onStart?.();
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
