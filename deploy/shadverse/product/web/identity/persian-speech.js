const locale = "fa-IR";

export async function persianRecognitionAvailable() {
  const Speech = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  return typeof Speech?.available === "function"
    && "processLocally" in new Speech()
    && (await Speech.available({ langs: [locale], processLocally: true })) === "available";
}

export async function recognizePersian(signal, onSpeechEnd) {
  const Speech = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  if (typeof Speech?.available !== "function") throw Error("speech_local");
  const speech = new Speech();
  if (!("processLocally" in speech)) throw Error("speech_local");
  const options = { langs: [locale], processLocally: true };
  if ((await Speech.available(options)) !== "available") throw Error("speech_local");
  signal.throwIfAborted();
  speech.lang = locale;
  speech.processLocally = true;
  speech.continuous = false;
  speech.interimResults = false;
  return new Promise((resolve, reject) => {
    function finish(error, text) {
      signal.removeEventListener("abort", cancel);
      speech.onresult = speech.onerror = speech.onend = speech.onspeechend = null;
      if (error) reject(error);
      else resolve(text);
    }
    function cancel() {
      finish(signal.reason);
      speech.abort();
    }
    speech.onspeechend = () => {
      speech.onspeechend = null;
      onSpeechEnd?.();
      // Request final results as soon as the local recognizer detects silence.
      try { speech.stop(); } catch { /* The recognizer may already be finalizing. */ }
    };
    speech.onresult = (event) => {
      const text = Array.from(event.results)
        .filter((result) => result.isFinal)
        .map((result) => result[0].transcript)
        .join(" ")
        .trim();
      if (text) {
        finish(null, text);
        // End capture before starting a reply or local playback.
        speech.abort();
      }
    };
    speech.onerror = ({ error }) =>
      finish(
        Error(
          error === "not-allowed" || error === "service-not-allowed"
            ? "speech_permission"
            : error === "language-not-supported"
              ? "speech_local"
              : "speech_empty",
        ),
      );
    speech.onend = () => finish(Error("speech_empty"));
    signal.addEventListener("abort", cancel, { once: true });
    try {
      speech.start();
    } catch {
      finish(Error("speech_local"));
    }
  });
}

export function localPersianVoice() {
  return globalThis.speechSynthesis
    ?.getVoices()
    .find((voice) => voice.localService && /^fa(?:-|$)/i.test(voice.lang));
}

export function speakPersian(text, voice, signal, { onStart, onCancel } = {}) {
  signal.throwIfAborted();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  return new Promise((resolve, reject) => {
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
    try {
      speechSynthesis.speak(utterance);
    } catch {
      finish(Error("speech_playback"));
    }
  });
}
