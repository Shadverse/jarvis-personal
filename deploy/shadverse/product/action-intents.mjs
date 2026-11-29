import { randomUUID } from "node:crypto";
import { normalizeMemoryText } from "./memory-context.mjs";

const intents = {
  createProject: /^(?:create project|ساخت پروژه|پروژه بساز)\s+(.+)$/iu,
  createTask: /^(?:add task|create task|ساخت وظیفه|وظیفه بساز)\s+(.+)$/iu,
  remind: /^(?:یادآوری وظیفه|remind task)\s+(.+?)\s+(?:تا|in)\s+([0-9۰-۹٠-٩]{1,4})\s+(دقیقه|ساعت|روز|minutes?|hours?|days?)(?:\s+دیگر)?$/iu,
  openSite: /^(?:open website|open site|باز کردن سایت|باز کردن وب‌سایت)\s+(https:\/\/\S+)$/iu,
};

function website(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && url.hostname.includes("."))
      return url.href;
  } catch {}
  return null;
}

export function openActionIntents(actions) {
  const pending = new Map();
  return {
    clear(sessionId) {
      pending.delete(sessionId);
    },
    execute(session, request) {
      const operation = request.action;
      const input = request.input;
      if (!input || typeof input !== "object" || Array.isArray(input))
        return { error: "intent_invalid" };
      const now = Date.now();
      for (const [id, item] of pending) if (item.expires <= now) pending.delete(id);
      if (operation === "intent.preview") {
        if (typeof input.message !== "string" || input.message.length > 400)
          return { error: "intent_invalid" };
        pending.delete(session.id);
        const message = input.message.trim();
        const projectName = intents.createProject.exec(message)?.[1]?.trim();
        const taskTitle = intents.createTask.exec(message)?.[1]?.trim();
        const destination = intents.openSite.exec(message)?.[1];
        if (destination) {
          const url = website(destination);
          return url ? { plan: { action: "browser.open", url } } : { error: "intent_invalid" };
        }
        let action, args, target, reminder;
        const match = intents.remind.exec(message);
        if (projectName) {
          if (projectName.length > 120 || /[\x00-\x1f\x7f]/u.test(projectName))
            return { error: "project_invalid" };
          action = "project.create";
          args = { name: projectName };
        } else if (taskTitle) {
          if (taskTitle.length > 200 || /[\x00-\x1f\x7f]/u.test(taskTitle))
            return { error: "task_invalid" };
          const reference = actions.listTasks(session.userId, input.projectId);
          if (reference.error) return { error: "project_missing" };
          action = "task.create";
          args = { projectId: reference.project.id, title: taskTitle };
          target = reference.project.name;
        } else if (match) {
          const [, title, digits, unit] = match;
          const amount = Number(digits.replace(/[۰-۹]/gu, (d) => d.charCodeAt(0) - 1776)
            .replace(/[٠-٩]/gu, (d) => d.charCodeAt(0) - 1632));
          const minutes = /^(?:روز|days?)$/iu.test(unit) ? 1440 : /^(?:ساعت|hours?)$/iu.test(unit) ? 60 : 1;
          if (amount < 1 || amount * minutes > 30 * 1440) return { error: "reminder_invalid" };
          const reference = actions.listTasks(session.userId, input.projectId);
          if (reference.error) return { error: "project_missing" };
          const candidates = reference.tasks.filter((task) => task.completed === null &&
            normalizeMemoryText(task.title) === normalizeMemoryText(title));
          if (candidates.length !== 1) return { error: "task_missing" };
          reminder = candidates[0];
          action = "task.setReminder";
          args = { projectId: reference.project.id, taskId: reminder.id, due: now + amount * minutes * 60_000 };
          target = reference.project.name;
        } else return { error: "intent_invalid" };
        if (pending.size >= 64) pending.delete(pending.keys().next().value);
        const id = randomUUID();
        pending.set(session.id, {
          id,
          owner: session.userId,
          action,
          args,
          expires: now + 120_000,
          ...(reminder ? { taskTitle: reminder.title, previousDue: reminder.due } : {}),
        });
        return { plan: { id, action, label: projectName ?? taskTitle ?? reminder?.title, target,
          ...(reminder ? { due: args.due } : {}) } };
      }
      if (
        !["intent.confirm", "intent.cancel"].includes(operation) ||
        typeof input.id !== "string" ||
        Object.keys(input).length !== 1
      )
        return { error: "intent_invalid" };
      const plan = pending.get(session.id);
      if (!plan || plan.id !== input.id || plan.owner !== session.userId)
        return { error: "intent_missing" };
      pending.delete(session.id);
      if (operation === "intent.cancel") return { status: "canceled" };
      if (plan.action === "task.setReminder") {
        const current = actions.listTasks(session.userId, plan.args.projectId).tasks?.find(({ id }) => id === plan.args.taskId);
        if (!current || current.completed !== null || current.title !== plan.taskTitle ||
            current.due !== plan.previousDue) return { error: "intent_missing" };
      }
      return actions.execute(session.userId, { action: plan.action, input: plan.args });
    },
  };
}
