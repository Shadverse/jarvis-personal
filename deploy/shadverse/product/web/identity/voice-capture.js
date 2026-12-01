class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(Math.round(sampleRate / 50));
    this.length = 0;
  }
  process(inputs) {
    for (const value of inputs[0]?.[0] ?? []) {
      this.frame[this.length++] = value;
      if (this.length === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(Math.round(sampleRate / 50));
        this.length = 0;
      }
    }
    return true;
  }
}
registerProcessor("voice-capture", VoiceCapture);
