import { pathToFileURL } from "node:url";

const gateways = {
  openrouter: "https://openrouter.ai/api/v1/models",
  "vercel-ai-gateway": "https://ai-gateway.vercel.sh/v1/models",
};
const modelId = /^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.:-]{0,126}$/u;
const price = /^(?:\d+(?:\.\d+)?)(?:e[+-]?\d+)?$/iu;
const zero = /^0+(?:\.0+)?(?:e[+-]?\d+)?$/iu;
const limit = 8 * 1024 * 1024;
export const catalogMaxAgeMs = 86_400_000;

export function cloudGateway(model) {
  const provider = model.slice(0, model.indexOf("/")).toLowerCase();
  return Object.hasOwn(gateways, provider) ? provider : null;
}
function priceClass(gateway, fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return "unknown";
  const valid = (value) => typeof value === "string" && price.test(value);
  const values = Object.values(fields);
  if (values.some((value) => valid(value) && !zero.test(value))) return "paid";
  const [input, output] = gateway === "openrouter" ? ["prompt", "completion"] : ["input", "output"];
  return valid(fields[input]) && valid(fields[output]) && values.every(valid) ? "listed_zero" : "unknown";
}

function normalize(gateway, payload) {
  if (!Array.isArray(payload?.data) || payload.data.length > 10_000) throw Error("invalid catalog");
  const listed = new Map();
  for (const row of payload.data) {
    if (typeof row?.id !== "string" || !modelId.test(row.id)) continue;
    if (listed.has(row.id)) {
      listed.set(row.id, { model: gateway + "/" + row.id, pricing: "unknown", modality: "unknown" });
      continue;
    }
    const outputs = gateway === "openrouter" ? row.architecture?.output_modalities : row.modalities?.output;
    const modality = (gateway === "openrouter" || row.type === "language") &&
      Array.isArray(outputs) && outputs.length === 1 && outputs[0] === "text" ? "text" : "unknown";
    listed.set(row.id, { model: gateway + "/" + row.id, pricing: priceClass(gateway, row.pricing), modality });
  }
  if (!listed.size) throw Error("empty catalog");
  return [...listed.values()];
}

async function fetchCatalog(gateway, fetcher) {
  const reply = await fetcher(gateways[gateway], {
    method: "GET", headers: { Accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!reply.ok || !reply.body || Number(reply.headers.get("content-length")) > limit)
    throw Error("catalog unavailable");
  const reader = reply.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw Error("catalog too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return normalize(gateway, JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

export async function discoverGatewayCatalog({ selected, fetcher = fetch } = {}) {
  const sources = {};
  const discovered = await Promise.all(Object.keys(gateways).map(async (gateway) => {
    try {
      const rows = await fetchCatalog(gateway, fetcher);
      sources[gateway] = { status: "listed", fetchedAt: Date.now() };
      return rows;
    } catch {
      sources[gateway] = { status: "unavailable" };
      return [];
    }
  }));
  const models = discovered.flat().filter(({ model }) => !selected || selected.has(model));
  return { version: 1, sources, models: models.sort((a, b) => a.model.localeCompare(b.model)) };
}

// Public list pricing is only one input. Admission also requires an independent
// operator review of the actual account, endpoint controls and effective policy.
export function cloudListing(snapshot, model, now) {
  const gateway = cloudGateway(model);
  if (!gateway || snapshot?.version !== 1 || !Array.isArray(snapshot.models)) return null;
  const source = snapshot.sources?.[gateway];
  if (source?.status !== "listed" || !Number.isSafeInteger(source.fetchedAt) ||
      source.fetchedAt > now || now - source.fetchedAt >= catalogMaxAgeMs) return null;
  const rows = snapshot.models.filter((row) => row?.model === model);
  if (rows.length !== 1) return null;
  const { pricing, modality } = rows[0];
  return {
    pricing: ["listed_zero", "paid"].includes(pricing) ? pricing : "unknown",
    textOnly: modality === "text",
    expires: source.fetchedAt + catalogMaxAgeMs,
    fixedModel: modelId.test(model.slice(gateway.length + 1)) &&
      (gateway === "openrouter" ? model.endsWith(":free") : !model.startsWith("vercel-ai-gateway/vmc/")),
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const selected = process.argv.slice(2);
  if (selected.some((model) => !cloudGateway(model) || !modelId.test(model.slice(model.indexOf("/") + 1)))) {
    console.error("Pass exact OpenClaw cloud model keys, or omit them for the full public catalog.");
    process.exitCode = 2;
  } else {
    const catalog = await discoverGatewayCatalog({ selected: selected.length ? new Set(selected) : undefined });
    console.log(JSON.stringify(catalog, null, 2));
    if (Object.values(catalog.sources).every(({ status }) => status !== "listed") ||
        selected.some((model) => !catalog.models.some((row) => row.model === model))) process.exitCode = 1;
  }
}
