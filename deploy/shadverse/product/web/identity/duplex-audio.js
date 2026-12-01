import { encodeVoiceWav, levelOf, voiceActivity } from "./voice-activity.js";
import { microphoneAvailable } from "./persian-speech.js";

export function duplexAudioAvailable() {
  return microphoneAvailable() && typeof globalThis.AudioWorkletNode === "function" &&
    Boolean(globalThis.AudioContext ?? globalThis.webkitAudioContext);
}

export class DuplexAudio {
  constructor(lifetime, onSpeech) {
    this.lifetime = lifetime;
    this.onSpeech = onSpeech;
    this.mic = 0;
    this.samples = new Float32Array(512);
    this.close = this.close.bind(this);
    lifetime.addEventListener("abort", this.close, { once: true });
  }
  async open() {
    const signal = this.lifetime;
    signal.throwIfAborted();
    if (!duplexAudioAvailable()) throw Error("duplex_device");
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    try {
      if (navigator.audioSession) {
        this.oldSession = navigator.audioSession.type;
        navigator.audioSession.type = "play-and-record";
      }
    } catch { /* Older WebKit versions select the category from the active input. */ }
    const context = (this.context = new Context());
    const resume = context.resume();
    const capture = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false,
    }).then((stream) => {
      if (signal.aborted || this.closed) stream.getTracks().forEach((track) => track.stop());
      else this.stream = stream;
      return stream;
    });
    try {
      if (!context.audioWorklet) throw Error("duplex_device");
      const [stream] = await Promise.all([
        capture, resume, context.audioWorklet.addModule("/identity/voice-capture.js"),
      ]);
      signal.throwIfAborted();
      this.playback = context.createAnalyser();
      this.playback.fftSize = this.samples.length;
      this.playback.connect(context.destination);
      this.capture = new AudioWorkletNode(context, "voice-capture");
      this.input = context.createMediaStreamSource(stream);
      this.mute = context.createGain();
      this.mute.gain.value = 0;
      this.input.connect(this.capture).connect(this.mute).connect(context.destination);
      const consume = voiceActivity(context.sampleRate, {
        onSpeech: () => { if (!this.queued) this.onSpeech(); },
        onTurn: (frames) => {
          if (this.pending) {
            const resolve = this.pending;
            this.pending = null;
            resolve(frames);
          } else this.queued ??= frames;
        },
      });
      this.capture.port.onmessage = ({ data }) => {
        if (this.closed) return;
        this.mic = levelOf(data);
        consume(data, this.outputLevel());
      };
      stream.getAudioTracks().forEach((track) => { track.onended = () => this.close(); });
    } catch (error) {
      void capture.catch(() => {});
      void resume.catch(() => {});
      this.close();
      if (["NotAllowedError", "SecurityError"].includes(error?.name)) throw Error("speech_permission");
      if (error?.name === "NotFoundError") throw Error("speech_mic");
      throw error;
    }
  }
  outputLevel() {
    if (!this.playing || !this.playback) return 0;
    this.playback.getFloatTimeDomainData(this.samples);
    return levelOf(this.samples);
  }
  level() { return [Math.min(1, 4 * (this.playing ? this.outputLevel() : this.mic)), 0]; }
  async listen() {
    this.lifetime.throwIfAborted();
    if (this.closed) throw Error("speech_mic");
    let frames = this.queued;
    this.queued = null;
    if (!frames) frames = await new Promise((resolve) => { this.pending = resolve; });
    if (!frames) throw this.lifetime.reason ?? Error("speech_mic");
    return encodeVoiceWav(frames, this.context.sampleRate);
  }
  async play(bytes, signal, onStart) {
    signal.throwIfAborted();
    if (this.closed) throw Error("speech_playback");
    const buffer = await this.context.decodeAudioData(bytes);
    signal.throwIfAborted();
    if (this.closed) throw Error("speech_playback");
    if (this.context.state !== "running") throw Error("speech_audio");
    const player = this.context.createBufferSource();
    player.buffer = buffer;
    player.connect(this.playback);
    await new Promise((resolve, reject) => {
      const finish = (error) => {
        signal.removeEventListener("abort", cancel);
        player.onended = null;
        player.disconnect();
        this.playing = false;
        this.player = null;
        if (error) reject(error);
        else resolve();
      };
      const cancel = () => {
        finish(signal.reason);
        try { player.stop(); } catch {}
      };
      this.player = player;
      this.playing = true;
      player.onended = () => finish();
      signal.addEventListener("abort", cancel, { once: true });
      try { player.start(); onStart(); }
      catch (error) { finish(error); }
    });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.lifetime.removeEventListener("abort", this.close);
    if (this.player) { try { this.player.stop(); } catch {} }
    this.pending?.(null);
    this.pending = this.queued = null;
    if (this.capture) { this.capture.port.onmessage = null; this.capture.port.close(); }
    this.stream?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    if (this.context?.state !== "closed") void this.context?.close().catch(() => {});
    if (this.oldSession !== undefined) {
      try { navigator.audioSession.type = this.oldSession; } catch {}
    }
  }
}
