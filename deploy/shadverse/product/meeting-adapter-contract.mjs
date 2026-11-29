const stages = {
  transcription: ["audio", "private"],
  diarization: ["audio", "private"],
  vision: ["image", "private"],
  summary: ["transcript", "private"],
  decisions: ["transcript", "private"],
  action_items: ["transcript", "private"],
  public_participation: ["transcript", "meeting"],
  creator_advice: ["transcript", "creator"],
  moderation: ["transcript", "meeting"],
};

export const meetingStages = Object.freeze(Object.fromEntries(
  Object.entries(stages).map(([id, [input, audience]]) => [id, Object.freeze({ input, audience })]),
));

export function processingContract(stage, reviewed, validatedAudio) {
  const policy = meetingStages[stage];
  if (!policy || reviewed.audience !== policy.audience ||
      !reviewed.selected.length || reviewed.selected.some((source) => source.kind !== policy.input))
    return null;
  let durationMs;
  if (policy.input === "audio") {
    const validation = validatedAudio?.validation;
    const provenance = validatedAudio?.provenance;
    if (reviewed.selected.length !== 1 || validation?.status !== "complete" ||
        provenance?.take !== reviewed.selected[0].id || !/^[0-9a-f]{64}$/u.test(provenance?.sha256 ?? "") ||
        !Number.isSafeInteger(validation.durationMs) || validation.durationMs <= 0 || validation.durationMs > 900_000)
      return null;
    durationMs = validation.durationMs;
  }
  return {
    version: 1, stage, locale: "fa-IR", audience: policy.audience, input: policy.input,
    sources: reviewed.selected.map(({ id, revision }) => ({ id, revision })),
    ...(durationMs === undefined ? {} : { durationMs, maxSpeakers: reviewed.participants ?? 30, originalSha256: validatedAudio.provenance.sha256 }),
    provider: { state: "blocked_provider", zeroCostRequired: true },
  };
}

const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max &&
  !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(value);

export function validateMeetingOutput(contract, output) {
  if (!contract || !output || output.version !== contract.version || output.audience !== contract.audience ||
      Object.keys(output).length !== 3 || !Array.isArray(output.items) ||
      !output.items.length || output.items.length > (contract.input === "audio" ? 500 : 30)) return false;
  const allowed = new Set(contract.sources.map(({ id }) => id));
  if (contract.input === "audio") {
    let until = 0;
    const transcript = contract.stage === "transcription";
    return output.items.every((item) => {
      if (!item || !allowed.has(item.source) || !Number.isSafeInteger(item.startMs) ||
          !Number.isSafeInteger(item.endMs) || item.startMs < until || item.startMs >= item.endMs ||
          item.endMs > contract.durationMs || (transcript ? !text(item.text, 1000) : Object.hasOwn(item, "text")) ||
          typeof item.uncertain !== "boolean" ||
          (item.speaker === null ? !item.uncertain : typeof item.speaker !== "string" || !/^S(?:[1-9]|[12][0-9]|30)$/u.test(item.speaker)) ||
          Object.keys(item).length !== (transcript ? 6 : 5)) return false;
      if (item.speaker && Number(item.speaker.slice(1)) > (contract.maxSpeakers ?? 30)) return false;
      until = item.endMs;
      return true;
    });
  }
  return output.items.every((item) =>
    item && Object.keys(item).length === 2 && text(item.text, 1500) &&
    Array.isArray(item.sources) && item.sources.length >= 1 && item.sources.length <= 8 &&
    new Set(item.sources).size === item.sources.length && item.sources.every((source) => allowed.has(source)));
}
