import { createHash, randomUUID } from "node:crypto";
import { documentKind } from "./document-analysis.mjs";

import { meetingStages as stages, processingContract } from "./meeting-adapter-contract.mjs";

const blocked = { status: 503, state: "blocked_provider", error: "meeting_provider_unavailable" };
const invalid = { status: 400, error: "meeting_pipeline_invalid" };
const missing = { status: 404, error: "meeting_pipeline_missing" };
const digest = (value) => createHash("sha256").update(value).digest("hex");
const imageTypes = ["png", "jpeg", "webp"];

export function openMeetingPipeline({ meetings, meetingAudio, documents, context, creator }) {
  const pending = new Map();

  function snapshot(session, request) {
    const entry = meetings.view(session.userId, request.id);
    if (!entry.meeting || !entry.meeting.consent || entry.meeting.withdrawn ||
        !["open", "closed"].includes(entry.meeting.state)) return null;
    const stage = stages[request.stage];
    if (stage.audience === "meeting" && entry.meeting.state !== "open") return null;
    if ((request.stage === "creator_advice" && (!creator(session) || entry.meeting.mode !== "advisor")) ||
        (request.stage === "public_participation" && !["participant", "moderator"].includes(entry.meeting.mode)) ||
        (request.stage === "moderation" && entry.meeting.mode !== "moderator")) return null;
    const selected = [];
    for (const id of request.sources) {
      if (stage.input === "audio") {
        const take = meetingAudio.read(session, id, true);
        if (take.meeting !== request.id || take.state !== "stopped") return null;
        selected.push({ id, kind: "audio", chunks: take.chunks.length, revision: digest(JSON.stringify(take.chunks)) });
      } else if (stage.input === "image") {
        const image = documents.get(session.userId, id);
        if (!image || (image.projectId !== null && image.projectId !== entry.meeting.project) ||
            !imageTypes.includes(documentKind(image.name)) || image.payload.length > 512 * 1024)
          return null;
        selected.push({ id, kind: "image", title: image.name, revision: digest(image.payload) });
      } else {
        const source = entry.entries.find((row) => row.id === id && row.kind === "transcript");
        if (!source) return null;
        selected.push({
          id, kind: "transcript", sequence: source.seq, elapsed: source.elapsed, text: source.text,
          speaker: source.speaker, uncertain: Boolean(source.uncertain),
          revision: digest(JSON.stringify([source.revision, source.text])),
        });
      }
    }
    const approvedContext = request.contextQuery ? context(session, entry.meeting.project, request.contextQuery) : [];
    if (!approvedContext) return null;
    const { id, mode, state, consent } = entry.meeting;
    return { selected, approvedContext, audience: stage.audience, participants: entry.meeting.participants, meetingRevision: digest(JSON.stringify([id, mode, state, consent])) };
  }

  return {
    catalog(owner, id) {
      const meeting = meetings.authorization(owner, id);
      if (!meeting) return missing;
      return {
        status: 200,
        stages: Object.entries(stages).map(([id, stage]) => ({ id, ...stage, state: "blocked_provider" })),
        images: documents.list(owner).filter((row) => (row.projectId === null || row.projectId === meeting.project) &&
          imageTypes.includes(documentKind(row.name)) && row.bytes <= 512 * 1024),
      };
    },
    async change(session, body, validateAudio) {
      if (!body || typeof body !== "object") return invalid;
      const now = Date.now();
      for (const [id, draft] of pending) if (draft.expires <= now) pending.delete(id);
      if (body.operation === "review") {
        if (!Object.hasOwn(stages, body.stage) || typeof body.id !== "string" ||
            !Array.isArray(body.sources) || !body.sources.length || body.sources.length > 8 ||
            new Set(body.sources).size !== body.sources.length || body.sources.some((id) => typeof id !== "string") ||
            Object.keys(body).some((key) => !["operation", "id", "stage", "sources", "contextQuery"].includes(key)) ||
            (body.contextQuery !== undefined && (typeof body.contextQuery !== "string" || body.contextQuery.length > 200)))
          return invalid;
        if (stages[body.stage].input === "audio" && body.sources.length !== 1) return invalid;
        const details = snapshot(session, body);
        if (!details) return missing;
        if (pending.size >= 64) pending.delete(pending.keys().next().value);
        const approval = randomUUID();
        pending.set(session.id, {
          approval, owner: session.userId, expires: now + 120_000,
          request: body, revision: digest(JSON.stringify(details)),
        });
        return { status: 200, state: "review", approval, expires: now + 120_000, ...details };
      }
      if (!["request", "cancel"].includes(body.operation) || typeof body.approval !== "string" ||
          Object.keys(body).length !== 2) return invalid;
      const draft = pending.get(session.id);
      if (!draft || draft.owner !== session.userId || draft.approval !== body.approval) return missing;
      pending.delete(session.id);
      if (body.operation === "cancel") return { status: 200, state: "canceled" };
      const reviewed = snapshot(session, draft.request);
      if (!reviewed || digest(JSON.stringify(reviewed)) !== draft.revision)
        return { status: 409, error: "meeting_pipeline_stale" };
      let audio;
      if (stages[draft.request.stage].input === "audio") {
        audio = await validateAudio(draft.request.id, draft.request.sources[0]);
        if (audio.status !== 200) return { ...audio, state: "blocked_validation" };
        const current = snapshot(session, draft.request);
        if (!current || digest(JSON.stringify(current)) !== draft.revision)
          return { status: 409, error: "meeting_pipeline_stale" };
      }
      const contract = processingContract(draft.request.stage, reviewed, audio);
      return contract ? blocked : { status: 422, error: "meeting_pipeline_invalid" };
    },
  };
}
