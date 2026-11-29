export const voiceStates = {
  idle: ["آماده", "Ready"],
  listening: ["در حال شنیدن", "Listening"],
  thinking: ["در حال اندیشیدن", "Thinking"],
  speaking: ["در حال سخن‌گفتن", "Speaking"],
  paused: ["متوقف", "Paused"],
  disconnected: ["اتصال برقرار نیست", "Disconnected"],
  error: ["خطا", "Error"],
};
export function energyCore(state = "idle", passive = false) {
  return `<div class="portrait" data-state="${state}" ${passive ? 'data-passive aria-hidden="true"' : 'role="img"'} aria-label="${document.documentElement.lang === "en" ? "JARVIS portrait drawn in luminous particles" : "چهرهٔ جارویس ترسیم‌شده با ذرات نورانی"}"><canvas aria-hidden="true"></canvas></div>`;
}
