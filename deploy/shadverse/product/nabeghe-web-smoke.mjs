import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { request } from "node:https";
import { isAbsolute, join } from "node:path";
import { economyBudgetRials, economyModel, nabegheEndpoint } from "./nabeghe-catalog.mjs";
import { readGatewayJson } from "./gateway.mjs";

export const smokePrompt = "در یک جمله بگو تهران پایتخت کدام کشور است؟";
const confirmation = "nabeghe_web_smoke_once";
const tokenLimit = 100;
const endpoint = nabegheEndpoint + "/chat/completions";

export async function privateText(file, limit) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077 || stat.size > limit)
      throw Error("Invalid private smoke credential or activation file.");
    const bytes = Buffer.alloc(limit + 1);
    const { bytesRead } = await handle.read(bytes);
    if (bytesRead > limit) throw Error("Invalid private smoke file.");
    return bytes.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

async function activation(directory) {
  const metadata = JSON.parse(await privateText(join(directory, "nabeghe-web-smoke.json"), 2048));
  if (metadata.confirmation !== confirmation ||
      !(typeof metadata.keyFile === "string" && isAbsolute(metadata.keyFile)) ||
      !Number.isSafeInteger(metadata.maxSpendableRial) ||
      metadata.maxSpendableRial < 1 || metadata.maxSpendableRial > economyBudgetRials ||
      metadata.autoRechargeDisabled !== true ||
      !Number.isSafeInteger(metadata.expiresAt) ||
      metadata.expiresAt <= Date.now() || metadata.expiresAt > Date.now() + 60 * 60_000)
    throw Error("Invalid or expired activation.");
  return metadata;
}

async function sendOnce(key, signal) {
  const data = Buffer.from(JSON.stringify({
    model: economyModel, messages: [{ role: "user", content: smokePrompt }],
    max_tokens: tokenLimit, n: 1, stream: false,
  }));
  const upstream = await new Promise((resolve, reject) => {
    const req = request(endpoint, {
      method: "POST", agent: false, signal,
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Content-Length": data.length },
    }, resolve);
    req.once("error", reject);
    req.end(data);
  });
  const cleanId = (value) => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,149}$/u.test(value) &&
    !value.includes(key) ? value : null;
  const charge = upstream.headers["x-nabeghe-cost-rial"];
  const evidence = {
    outcome: "http_error",
    httpStatus: upstream.statusCode ?? null,
    reportedUpstreamModel: cleanId(upstream.headers["x-nabeghe-upstream-model"]),
    providerRequestId: cleanId(upstream.headers["x-request-id"]),
    chargeRial: typeof charge === "string" && /^\d{1,15}(?:\.\d{1,6})?$/u.test(charge) ? charge : null,
    responseModel: null,
    usage: null,
  };
  if (upstream.statusCode !== 200) {
    upstream.destroy();
    return { evidence };
  }
  const result = await readGatewayJson(upstream, 256 * 1024).catch(() => null);
  evidence.responseModel = cleanId(result?.model);
  evidence.providerRequestId ??= cleanId(result?.id);
  if (result?.usage) {
    const counts = Object.fromEntries(["prompt_tokens", "completion_tokens", "total_tokens"]
      .filter((name) => Number.isSafeInteger(result.usage[name]) && result.usage[name] >= 0)
      .map((name) => [name, result.usage[name]]));
    if (Object.keys(counts).length) evidence.usage = counts;
  }
  const full = result?.choices?.[0]?.message;
  const reply = typeof full?.content === "string" && !full.content.includes(key) ? full.content.trim().slice(0, 1000) : "";
  evidence.outcome = evidence.usage?.completion_tokens > tokenLimit ? "output_overrun"
    : full?.tool_calls?.length || full?.function_call ? "unexpected_tool_response"
    : reply ? "response_received" : "response_uncertain";
  return { evidence, ...(evidence.outcome === "response_received" && { reply }) };
}

export function openNabegheWebSmoke(db, directory) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_nabeghe_web_smoke (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), owner INTEGER NOT NULL,
      started INTEGER NOT NULL, attested_irr INTEGER NOT NULL, evidence TEXT
    );
  `);
  const row = db.prepare("SELECT started,attested_irr,evidence FROM model_nabeghe_web_smoke WHERE singleton=1");
  const consume = db.prepare("INSERT OR IGNORE INTO model_nabeghe_web_smoke VALUES (1,?,?,?,NULL)");
  const finish = db.prepare("UPDATE model_nabeghe_web_smoke SET evidence=? WHERE singleton=1");
  const view = (attempt) => ({
    state: "consumed", started: attempt.started, maxSpendableRial: attempt.attested_irr,
    evidence: attempt.evidence ? JSON.parse(attempt.evidence) : { outcome: "pending_or_interrupted" },
  });
  return {
    async inspect() {
      const attempt = row.get();
      if (attempt) return view(attempt);
      const armed = await activation(directory).catch(() => null);
      return armed ? { state: "armed", maxSpendableRial: armed.maxSpendableRial, prompt: smokePrompt } : null;
    },
    async run(owner, permitted, safety) {
      if (row.get()) return { error: "smoke_consumed", status: 409 };
      const armed = await activation(directory).catch(() => null);
      if (!armed) return { error: "smoke_unarmed", status: 409 };
      const key = (await privateText(armed.keyFile, 1024).catch(() => "")).trim();
      if (!/^sk-nabegheapi-[A-Za-z0-9_-]{8,240}$/u.test(key)) return { error: "smoke_unarmed", status: 409 };
      if (!permitted() || safety.aborted || armed.expiresAt <= Date.now())
        return { error: "smoke_unarmed", status: 409 };
      // The durable singleton is acquired before starting the outbound request.
      if (!consume.run(owner, Date.now(), armed.maxSpendableRial).changes)
        return { error: "smoke_consumed", status: 409 };
      const { evidence, reply } = await sendOnce(key, AbortSignal.any([safety, AbortSignal.timeout(30_000)]))
        .catch(() => ({ evidence: { outcome: "transport_uncertain" } }));
      finish.run(JSON.stringify(evidence));
      return { result: view(row.get()), reply };
    },
  };
}
