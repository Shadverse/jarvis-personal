import { createHash } from "node:crypto";
import { request } from "node:https";
import { dirname, isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { economyBudgetRials, inspectNabegheCatalog, nabegheEndpoint } from "./nabeghe-catalog.mjs";
import { privateText } from "./nabeghe-web-smoke.mjs";
import { readGatewayJson } from "./gateway.mjs";
import { validPaidRequestId } from "./paid-models.mjs";

export const nabegheChatRoute = "nabeghe-creator-chat";
const maxOutputTokens = 100;
const microsPerRial = 1_000_000;
const budget = economyBudgetRials * microsPerRial;
const policyName = "nabeghe-chat.json";
const receiptFields = ["requestId", "model", "chargeRial"];
const providerModel = /^(?!nabeghe\/)[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*$/u;
const auditId = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/u;
const keyPattern = /^sk-nabegheapi-[A-Za-z0-9_-]{8,240}$/u;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const pathPattern = /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*){0,3}$/u;

function microrials(value) {
  if (!["number", "string"].includes(typeof value) || !/^\d{1,8}(?:\.\d{1,6})?$/u.test(String(value))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  return Number(whole) * microsPerRial + Number(fraction.padEnd(6, "0"));
}

function tariffKey(value) {
  if (typeof value === "number") return value > 0 && Number.isFinite(value) ? JSON.stringify(value) : null;
  if (!isObject(value)) return null;
  const fields = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  if (!fields.length || fields.length > 20 || !fields.some(([, rate]) => rate > 0) ||
      fields.some(([key, rate]) => !/^[a-z][a-z0-9_]{0,39}$/u.test(key) ||
        typeof rate !== "number" || !Number.isFinite(rate) || rate < 0)) return null;
  return JSON.stringify(fields);
}

function at(value, path) {
  for (const segment of path.split(".")) {
    if (!isObject(value) || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
}

function readReceipt(result, mapping, key) {
  const receipt = result?._nabeghe;
  if (!isObject(receipt)) return null;
  const id = at(receipt, mapping.requestId);
  const model = at(receipt, mapping.model);
  const charge = microrials(at(receipt, mapping.chargeRial));
  const usage = result.usage;
  const counts = [usage?.prompt_tokens, usage?.completion_tokens, usage?.total_tokens];
  if (typeof id !== "string" || !auditId.test(id) || id.includes(key) ||
      typeof model !== "string" || model.length > 120 || !providerModel.test(model) || model.includes(key) ||
      charge === null || counts.some((n) => !Number.isSafeInteger(n) || n < 0 || n > 10_000_000) ||
      counts[0] + counts[1] !== counts[2]) return null;
  return { id, model, charge, counts };
}

async function readPolicy(file, now = Date.now()) {
  const raw = await privateText(file, 8192);
  const config = JSON.parse(raw);
  const { model, keyFile, previousReceiptFile, receiptFields: mapping, expiresAt } = config;
  const tariff = tariffKey(config.pricing_rial_per_mtok);
  const prior = microrials(config.allPreviousChargesRial);
  const ceiling = microrials(config.providerHardCapRial);
  if (typeof model !== "string" || model.length > 120 || !providerModel.test(model) ||
      ![keyFile, previousReceiptFile].every((v) => typeof v === "string" && isAbsolute(v)) ||
      !isObject(mapping) || Object.keys(mapping).length !== receiptFields.length ||
      !receiptFields.every((name) => typeof mapping[name] === "string" && pathPattern.test(mapping[name])) ||
      new Set(Object.values(mapping)).size !== receiptFields.length || !tariff ||
      prior === null || ceiling === null || ceiling < 1 || prior + ceiling > budget ||
      config.providerEnforcesCumulativeHardCap !== true || config.dedicatedCredential !== true ||
      config.autoRechargeDisabled !== true || config.providerPinnedModelNoFallbackOrRetry !== true ||
      !Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 24 * 60 * 60_000)
    throw Error("Invalid Creator chat activation.");
  const key = (await privateText(keyFile, 1024)).trim();
  if (!keyPattern.test(key)) throw Error("Invalid Creator chat credential.");
  const previous = JSON.parse(await privateText(previousReceiptFile, 256 * 1024));
  const receipt = readReceipt(previous, mapping, key);
  if (!receipt || previous.model !== receipt.model || receipt.charge > prior)
    throw Error("Prior receipt is invalid or previous charges are incomplete.");
  return { config, key, tariff, prior, ceiling, receipt, previousId: previous.id,
    identity: hash(JSON.stringify([hash(key), prior, ceiling, receipt.id, receipt.charge])) };
}

function smokeOwner(db, policy) {
  const smoke = db.prepare("SELECT owner,evidence FROM model_nabeghe_web_smoke WHERE singleton=1").get();
  const evidence = JSON.parse(smoke?.evidence ?? "null");
  if (evidence?.outcome !== "response_received" || evidence.responseModel !== policy.receipt.model ||
      evidence.usage?.total_tokens !== policy.receipt.counts[2] ||
      !evidence.providerRequestId || ![policy.receipt.id, policy.previousId].includes(evidence.providerRequestId) ||
      (evidence.chargeRial != null && microrials(evidence.chargeRial) !== policy.receipt.charge))
    throw Error("Archived receipt does not match the saved web smoke.");
  return smoke.owner;
}

async function verifyTariff(policy, catalog = inspectNabegheCatalog) {
  const checked = await catalog(policy.key, [policy.config.model]);
  const match = checked.listed.find(({ id }) => id === policy.config.model);
  if (!match?.present || tariffKey(match.pricing_rial_per_mtok) !== policy.tariff) throw Error("Tariff unavailable or changed.");
}

async function dispatch(key, model, messages, signal) {
  const data = Buffer.from(JSON.stringify({ model, messages, max_tokens: maxOutputTokens, n: 1, stream: false }));
  const upstream = await new Promise((resolve, reject) => {
    const req = request(nabegheEndpoint + "/chat/completions", {
      method: "POST", agent: false, signal,
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Content-Length": data.length },
    }, resolve);
    req.once("error", reject);
    req.end(data);
  });
  if (upstream.statusCode !== 200) {
    upstream.destroy();
    return { status: upstream.statusCode };
  }
  return { status: 200, result: await readGatewayJson(upstream, 256 * 1024) };
}

export async function openCreatorNabegheChat(db, directory, { catalog, send = dispatch } = {}) {
  const file = join(directory, policyName);
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_nabeghe_chat_budget (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), owner INTEGER NOT NULL,
      identity TEXT NOT NULL, prior INTEGER NOT NULL, provider_cap INTEGER NOT NULL,
      prior_receipt TEXT NOT NULL, stopped INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS model_nabeghe_chat_attempts (
      request TEXT PRIMARY KEY, started INTEGER NOT NULL, model TEXT NOT NULL, tariff TEXT NOT NULL,
      reserved INTEGER NOT NULL, state TEXT NOT NULL, evidence TEXT, receipt TEXT UNIQUE, charged INTEGER
    );
  `);
  const anchor = db.prepare("SELECT * FROM model_nabeghe_chat_budget WHERE singleton=1");
  const initialize = db.prepare("INSERT OR IGNORE INTO model_nabeghe_chat_budget VALUES (1,?,?,?,?,?,0)");
  const stop = db.prepare("UPDATE model_nabeghe_chat_budget SET stopped=1 WHERE singleton=1 AND stopped=0");
  const attempt = db.prepare("SELECT reserved FROM model_nabeghe_chat_attempts WHERE request=?");
  const duplicateReceipt = db.prepare("SELECT 1 FROM model_nabeghe_chat_attempts WHERE receipt=?");
  const total = db.prepare(`SELECT COALESCE(SUM(charged),0) AS spent,
    COALESCE(SUM(CASE WHEN state!='settled' THEN reserved ELSE 0 END),0) AS held
    FROM model_nabeghe_chat_attempts`);
  const record = db.prepare("INSERT INTO model_nabeghe_chat_attempts VALUES (?,?,?,?,?,'pending',NULL,NULL,NULL)");
  const settle = db.prepare("UPDATE model_nabeghe_chat_attempts SET state=?,evidence=?,receipt=?,charged=? WHERE request=? AND state='pending'");
  const last = db.prepare("SELECT model,state,evidence FROM model_nabeghe_chat_attempts ORDER BY rowid DESC LIMIT 1");
  const transaction = (callback) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = callback();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  let admitted = null;
  try {
    const policy = await readPolicy(file);
    const owner = smokeOwner(db, policy);
    await verifyTariff(policy, catalog);
    const valid = transaction(() => {
      initialize.run(owner, policy.identity, policy.prior, policy.ceiling, policy.receipt.id);
      const current = anchor.get();
      return current.owner === owner && current.identity === policy.identity && !current.stopped;
    });
    if (valid) admitted = { owner, policy };
  } catch {
    // All activation failures leave ordinary model routes available and this route closed.
  }

  const remaining = () => {
    const { spent, held } = total.get();
    return admitted ? Math.max(0, Math.min(budget - admitted.policy.prior, admitted.policy.ceiling) - spent - held) : 0;
  };
  const enabled = (owner) => admitted?.owner === owner && !anchor.get()?.stopped &&
    admitted.policy.config.expiresAt > Date.now() && remaining() > 0;
  return {
    choice(owner) {
      return enabled(owner) ? { id: nabegheChatRoute, provider: "nabeghe", model: admitted.policy.config.model,
        cost: "paid", eligible: true, paused: false, languages: ["fa", "en"] } : null;
    },
    inspect(owner) {
      const current = anchor.get();
      if (current?.owner !== owner) return null;
      const latest = last.get();
      const { spent, held } = total.get();
      return { status: enabled(owner) ? "configured" : "closed", stopped: Boolean(current.stopped),
        cumulativeLimitRial: economyBudgetRials,
        priorRial: current.prior / microsPerRial, providerCapRial: current.provider_cap / microsPerRial,
        chargedRial: spent / microsPerRial, heldRial: held / microsPerRial,
        remainingRial: remaining() / microsPerRial,
        last: latest && { model: latest.model, state: latest.state,
          evidence: latest.evidence && JSON.parse(latest.evidence) } };
    },
    stop(owner) {
      if (anchor.get()?.owner !== owner) return false;
      stop.run();
      return true;
    },
    async run(owner, id, messages, permitted, signal, gatewayToken) {
      if (!validPaidRequestId(id)) return { error: "paid_request_id" };
      if (attempt.get(id)) return { error: "paid_duplicate" };
      if (!enabled(owner)) return { error: "paid_closed" };
      const { policy } = admitted;
      try {
        const current = await readPolicy(file);
        if (current.identity !== policy.identity || current.tariff !== policy.tariff ||
            JSON.stringify(current.config) !== JSON.stringify(policy.config)) throw Error("Activation changed.");
        await verifyTariff(current, catalog);
      } catch {
        // A changed tariff, revoked config or unavailable catalog requires operator review.
        admitted = null;
        return { error: "paid_closed" };
      }
      if (!permitted() || signal.aborted) return { error: "paid_closed" };
      if (messages.some(({ content }) => content.includes(policy.key) || content.includes(gatewayToken)))
        return { error: "message" };
      const reserved = transaction(() => {
        if (attempt.get(id)) return "paid_duplicate";
        if (!enabled(owner)) return "paid_closed";
        // Reserve the entire remaining provider-enforced balance. A tariff observation
        // is not a debit guarantee, and uncertain outcomes must retain the full hold.
        record.run(id, Date.now(), policy.config.model, policy.tariff, remaining());
        return null;
      });
      if (reserved) return { error: reserved };
      const outcome = await send(policy.key, policy.config.model, messages,
        AbortSignal.any([signal, AbortSignal.timeout(30_000)])).catch(() => null);
      const receipt = readReceipt(outcome?.result, policy.config.receiptFields, policy.key);
      const result = outcome?.result;
      const replyMessage = result?.choices?.[0]?.message;
      const reply = result?.choices?.length === 1 && replyMessage?.role === "assistant" &&
        !Object.hasOwn(replyMessage, "tool_calls") && !Object.hasOwn(replyMessage, "function_call") &&
        typeof replyMessage.content === "string" && !replyMessage.content.includes(policy.key) &&
        !replyMessage.content.includes(gatewayToken) ? replyMessage.content.trim() : "";
      const metered = transaction(() => {
        const row = attempt.get(id);
        const unique = receipt && receipt.id !== policy.receipt.id && !duplicateReceipt.get(receipt.id);
        const verified = unique && result.model === policy.config.model &&
          receipt.model === policy.config.model && receipt.charge <= row.reserved && receipt.counts[1] <= maxOutputTokens;
        settle.run(verified ? "settled" : "uncertain", JSON.stringify({
          httpStatus: outcome?.status ?? null,
          ...(receipt && { model: receipt.model, requestId: receipt.id, usage: receipt.counts,
            chargeRial: receipt.charge / microsPerRial }),
        }), unique ? receipt.id : null, verified ? receipt.charge : null, id);
        return verified;
      });
      return metered && reply && !signal.aborted ? { reply } : { error: metered ? "gateway" : "paid_metering" };
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const file = process.argv[2];
    if (!file || !isAbsolute(file) || process.argv.length !== 3) throw Error();
    if (file !== join(dirname(file), policyName)) throw Error();
    const policy = await readPolicy(file);
    const store = new DatabaseSync(join(dirname(file), "gate.sqlite"), { readOnly: true });
    try { smokeOwner(store, policy); } finally { store.close(); }
    await verifyTariff(policy);
    console.log(JSON.stringify({ model: policy.config.model, pricing_rial_per_mtok: policy.config.pricing_rial_per_mtok,
      priorReceipt: { id: policy.receipt.id, model: policy.receipt.model, usage: policy.receipt.counts,
        chargeRial: policy.receipt.charge / microsPerRial }, priorTotalRial: policy.prior / microsPerRial,
      providerCapRial: policy.ceiling / microsPerRial }));
  } catch {
    console.error("Creator Nabeghe preflight failed. Check private receipt, policy, key, expiry and authenticated tariff.");
    process.exitCode = 1;
  }
}
