import { loadLocalInventory } from "./local-inventory.mjs";

const identifier = /^[a-zA-Z0-9_.:/@+-]{1,96}$/u;
const readField = (value) => (typeof value === "string" && identifier.test(value) ? value : null);
const state = (row) => {
  if (row.disabled) return "disabled";
  if (row.blockedByAllowlist || row.blockedByAgentFilter) return "restricted";
  if (row.platformIncompatible) return "incompatible";
  if (row.eligible !== true) return "requirements_missing";
  return "eligible";
};

export async function loadSkillInventory(env = process.env, creatorPort = 18789) {
  const call = await loadLocalInventory(env, "SKILLS", [creatorPort, Number(env.JARVIS_DEVICES_PORT)]);
  if (!call) return null;
  const agentId = readField(env.JARVIS_SKILLS_AGENT);
  if (!agentId) throw Error("Expected an approved skill inventory agent.");
  return async (signal) => {
    const result = await call("skills.status", { agentId }, signal);
    if (!Array.isArray(result?.skills)) throw Error("Invalid skills response.");
    return result.skills.slice(0, 100).flatMap((row) => {
      const id = readField(row?.skillKey);
      if (!id || typeof row.name !== "string") return [];
      return [{
        id,
        name: readField(row.name) ?? id,
        status: state(row),
        bundled: row.bundled === true,
        version: row.clawhub?.valid === true ? readField(row.clawhub.installedVersion) : null,
        ...(row.clawhub?.valid === true && typeof row.clawhub.fileTreeSha256 === "string" &&
          /^[0-9a-f]{64}$/u.test(row.clawhub.fileTreeSha256) ? { digest: row.clawhub.fileTreeSha256 } : {}),
      }];
    });
  };
}
