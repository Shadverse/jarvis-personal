import assert from "node:assert/strict";
import test from "node:test";
import { meetingStages, processingContract, validateMeetingOutput } from "../meeting-adapter-contract.mjs";

test("meeting adapters require verified original scope, time ranges, source references and uncertainty", () => {
  const reviewedAudio = { audience: "private", selected: [{ id: "take", revision: "r1", kind: "audio" }] };
  const audio = { validation: { status: "complete", durationMs: 4200 }, provenance: { take: "take", sha256: "a".repeat(64) } };
  const contract = processingContract("diarization", reviewedAudio, audio);
  assert.equal(contract.locale, "fa-IR");
  assert.equal(processingContract("diarization", { ...reviewedAudio, participants: 2 }, audio).maxSpeakers, 2);
  assert.equal(contract.provider.state, "blocked_provider");
  assert.equal(processingContract("diarization", reviewedAudio, { ...audio, validation: { status: "recoverable_prefix" } }), null);
  assert.equal(processingContract("transcription", reviewedAudio, { ...audio, provenance: { ...audio.provenance, take: "wrong" } }), null);
  const first = { source: "take", startMs: 0, endMs: 800, speaker: null, uncertain: true };
  const second = { ...first, startMs: 1000, endMs: 4200, speaker: "S2", uncertain: false };
  const inspect = (items, audience = "private") => validateMeetingOutput(contract, { version: 1, audience, items });
  assert.ok(inspect([first, second]));
  assert.equal(inspect([{ ...first, text: "نباید مدل متن اضافه کند" }]), false);
  const transcription = processingContract("transcription", reviewedAudio, audio);
  assert.ok(validateMeetingOutput(transcription, { version: 1, audience: "private",
    items: [{ ...first, text: "گفتار مصنوعی" }] }));
  assert.equal(validateMeetingOutput(transcription, { version: 1, audience: "private", items: [first] }), false);
  assert.equal(inspect([{ ...first, uncertain: false }]), false);
  assert.equal(inspect([{ ...first, speaker: "Alice" }]), false);
  assert.equal(inspect([{ ...first, source: "another" }]), false);
  assert.equal(inspect([first, { ...second, startMs: 799 }]), false);
  assert.equal(inspect([first, { ...second, endMs: 4201 }]), false);
  assert.equal(inspect([first], "meeting"), false);
  for (const [stage, policy] of Object.entries(meetingStages)) {
    if (policy.input === "audio") continue;
    const approved = processingContract(stage, { audience: policy.audience, selected: [
      { id: "selected", kind: policy.input, revision: "r2" },
    ] });
    const output = { version: 1, audience: policy.audience, items: [{ text: "Synthetic only", sources: ["selected"] }] };
    assert.ok(validateMeetingOutput(approved, output));
    assert.equal(validateMeetingOutput(approved, { ...output, items: [{ text: "claim", sources: ["foreign"] }] }), false);
    assert.equal(validateMeetingOutput(approved, { ...output, items: [{ text: "claim", sources: [] }] }), false);
  }
});
