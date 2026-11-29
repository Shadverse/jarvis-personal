import { readEvents } from "./stream-events.mjs";

export async function readGatewayChatStream(upstream, secret, started, emit, { rejectTools = false } = {}) {
  const secrets = Array.isArray(secret) ? secret : [secret];
  let held = "",
    firstTextMs = null;
  function visible(value) {
    if (!value) return;
    if (firstTextMs === null && value.trim()) firstTextMs = Math.round(performance.now() - started);
    emit(value);
  }
  for await (const { event, payload } of readEvents(upstream)) {
    if (rejectTools && (event.includes("function_call") || payload?.item?.type?.endsWith?.("_call")))
      return { result: null, firstTextMs };
    if (event === "response.output_text.delta" && typeof payload?.delta === "string") {
      const incoming = held + payload.delta;
      if (secrets.some((value) => incoming.includes(value))) return { result: null, firstTextMs };
      let suffix = 0;
      for (const value of secrets) {
        let matched = Math.min(value.length - 1, incoming.length);
        while (matched > suffix && !value.startsWith(incoming.slice(-matched))) matched--;
        suffix = Math.max(suffix, matched);
      }
      const end = incoming.length - suffix;
      visible(incoming.slice(0, end));
      held = incoming.slice(end);
    } else if (event === "error") {
      return { result: { error: { code: payload?.code ?? payload?.error?.code } }, firstTextMs };
    } else if (["response.completed", "response.failed", "response.incomplete"].includes(event)) {
      const result = payload?.response ?? null;
      // The final response supplies the canonical persisted reply. Any held
      // suffix is omitted from previews and restored only by that validated reply.
      return { result, firstTextMs };
    }
  }
  return { result: null, firstTextMs };
}
