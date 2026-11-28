import { randomUUID } from "node:crypto";

export const notification = Object.freeze({
  title: "SHADVERSE JARVIS",
  body: "Notification test requested from your account.",
  priority: "passive",
  delivery: "system",
});

export function openDeviceActions({ grant, supports, dispatch, audit, timeout = 7000 }) {
  const pending = new Map();
  const running = new Set();
  const unavailable = { status: 404, error: "device_action_missing" };

  return async function change(session, body, current, connection = new AbortController().signal) {
    const now = Date.now();
    for (const [id, plan] of pending) if (plan.expires <= now) pending.delete(id);
    if (body?.operation === "preview") {
      if (Object.keys(body).length !== 3 || body.capability !== "system.notify" ||
          typeof body.device !== "string")
        return { status: 400, error: "device_action_invalid" };
      const before = grant(session.userId, body.device);
      if (!current() || !before) return unavailable;
      const supported = await supports(body.device, AbortSignal.any([connection, AbortSignal.timeout(timeout)])).catch(() => false);
      const after = grant(session.userId, body.device);
      if (connection.aborted || !current() || after?.revision !== before.revision) return unavailable;
      if (!supported) return { status: 409, error: "device_action_unsupported" };
      if (pending.size >= 64) pending.delete(pending.keys().next().value);
      const plan = {
        id: randomUUID(), device: body.device, revision: before.revision, owner: session.userId,
        admission: connection,
        expires: Math.min(Date.now() + 120_000, before.expires),
      };
      pending.set(session.id, plan);
      return { status: 200, plan: {
        id: plan.id, label: before.label, capability: "system.notify",
        args: notification, expires: plan.expires,
      } };
    }

    if (!["cancel", "confirm"].includes(body?.operation) || Object.keys(body).length !== 2 ||
        typeof body.id !== "string")
      return { status: 400, error: "device_action_invalid" };
    const plan = pending.get(session.id);
    if (!plan || plan.admission.aborted || plan.id !== body.id || plan.owner !== session.userId || !current()) return unavailable;
    if (body.operation === "cancel") {
      pending.delete(session.id);
      audit(plan, "canceled");
      return { status: 200, outcome: "canceled" };
    }
    const valid = () => current() && grant(session.userId, plan.device)?.revision === plan.revision;
    if (!valid()) {
      pending.delete(session.id);
      return unavailable;
    }
    if (running.has(session.id) || running.size >= 2)
      return { status: 409, error: "device_action_busy" };

    pending.delete(session.id);
    running.add(session.id);
    const stop = new AbortController();
    const signal = AbortSignal.any([connection, stop.signal, AbortSignal.timeout(timeout)]);
    const watch = setInterval(() => {
      if (!valid()) stop.abort();
    }, 75);
    let outcome = "unconfirmed";
    try {
      if (!await supports(plan.device, signal)) {
        outcome = "unsupported";
        return { status: 409, error: "device_action_unsupported" };
      }
      if (signal.aborted || !valid()) return unavailable;
      const acknowledged = await dispatch(plan.device, plan.id, signal, valid);
      if (!valid()) return unavailable;
      if (!acknowledged || signal.aborted) return { status: 502, error: "device_action_unconfirmed" };
      outcome = "acknowledged";
      return { status: 200, outcome };
    } catch {
      return valid() ? { status: 502, error: "device_action_unconfirmed" } : unavailable;
    } finally {
      clearInterval(watch);
      running.delete(session.id);
      audit(plan, outcome);
    }
  };
}
