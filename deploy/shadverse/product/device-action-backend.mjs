import { realpath } from "node:fs/promises";
import { notification } from "./device-actions.mjs";
import { loadLocalInventory } from "./local-inventory.mjs";

export async function loadDeviceActionBackend(env = process.env, creatorPort = 18789) {
  if (!env.JARVIS_DEVICE_ACTIONS_OPENCLAW) return null;
  const root = await realpath(env.JARVIS_DEVICE_ACTIONS_STATE);
  for (const profile of ["DEVICES", "SKILLS", "MCP"]) {
    const state = env[`JARVIS_${profile}_STATE`];
    if (state && await realpath(state) === root)
      throw Error("Use a separate device action profile.");
  }
  const call = await loadLocalInventory(
    env, "DEVICE_ACTIONS",
    [creatorPort, Number(env.JARVIS_DEVICES_PORT), Number(env.JARVIS_SKILLS_PORT)],
    (config) => config.gateway?.nodes?.pluginTools?.enabled === false,
  );
  return {
    async supports(nodeId, signal) {
      const node = await call("node.describe", { nodeId }, signal);
      return node?.nodeId === nodeId && node.paired === true && node.connected === true &&
        /^windows$/iu.test(node.platform ?? "") && Array.isArray(node.commands) &&
        node.commands.includes("system.notify");
    },
    async dispatch(nodeId, idempotencyKey, signal, admit) {
      const result = await call("node.invoke", {
        nodeId,
        command: "system.notify",
        params: notification,
        idempotencyKey,
        timeoutMs: 2500,
      }, signal, admit);
      return result?.ok === true && result.nodeId === nodeId && result.command === "system.notify";
    },
  };
}
