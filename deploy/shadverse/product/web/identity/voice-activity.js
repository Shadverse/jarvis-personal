export function levelOf(samples) {
  let total = 0;
  for (const sample of samples) total += sample * sample;
  return Math.sqrt(total / samples.length);
}

export function voiceActivity(sampleRate, { onSpeech, onTurn }) {
  let room = 0.003, lead = [], leadTime = 0, frames = null, elapsed = 0, voiced = 0, quiet = 0, attack = 0;
  return (samples, playback = 0) => {
    const ms = samples.length * 1000 / sampleRate;
    const power = levelOf(samples);
    const hot = power > Math.max(0.012, room * 3.4, playback * 0.42);
    if (!frames) {
      lead.push({ samples, ms });
      leadTime += ms;
      while (leadTime > 260 && lead.length > 1) leadTime -= lead.shift().ms;
      attack = hot ? attack + ms : 0;
      if (!hot && playback < 0.025) room = 0.95 * room + 0.05 * Math.min(power, 0.015);
      if (attack < (playback > 0.02 ? 220 : 180)) return;
      frames = lead.map((entry) => entry.samples);
      elapsed = leadTime;
      voiced = attack;
      quiet = 0;
      lead = [];
      leadTime = attack = 0;
      onSpeech();
      return;
    }
    frames.push(samples);
    elapsed += ms;
    if (hot) { voiced += ms; quiet = 0; }
    else quiet += ms;
    if (quiet < 500 && elapsed < 11_500) return;
    const turn = frames;
    frames = null;
    if (voiced >= 180) onTurn(turn);
  };
}

export function encodeVoiceWav(frames, sourceRate) {
  const size = frames.reduce((sum, frame) => sum + frame.length, 0);
  const input = new Float32Array(size);
  let offset = 0;
  for (const frame of frames) {
    input.set(frame, offset);
    offset += frame.length;
  }
  const rate = 16000, ratio = sourceRate / rate;
  const length = Math.min(rate * 12, Math.floor(size / ratio));
  const wav = new Uint8Array(44 + 2 * length), data = new DataView(wav.buffer);
  const tag = (at, text) => wav.set(new TextEncoder().encode(text), at);
  tag(0, "RIFF");
  data.setUint32(4, wav.length - 8, true);
  tag(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, rate, true);
  data.setUint32(28, 2 * rate, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  tag(36, "data");
  data.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
    let value = 0;
    for (let j = from; j < to; j++) value += input[j] ?? 0;
    data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, value / (to - from))) * 32767, true);
  }
  let binary = "";
  for (let i = 0; i < wav.length; i += 0x4000)
    binary += String.fromCharCode(...wav.subarray(i, i + 0x4000));
  return btoa(binary);
}
