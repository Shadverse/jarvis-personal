import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { Readable } from "node:stream";
import { readGatewayChatStream } from "../chat-stream.mjs";
import { cloudListing, discoverGatewayCatalog, catalogMaxAgeMs } from "../gateway-catalog.mjs";
import { createModelRegistry, loadModelPolicy } from "../models.mjs";

const openrouterModel = "openrouter/example/chat:free";
const vercelModel = "vercel-ai-gateway/example/chat";
const text = { architecture: { output_modalities: ["text"] } };
const openrouterRows = [
  { id: "example/chat:free", ...text, pricing: { prompt: "0", completion: "0.00000", request: "0e-8" } },
  { id: "example/unexpected:free", ...text, pricing: { prompt: 0, completion: 0 } },
  { id: "example/future:free", ...text, pricing: { prompt: "0" } },
  { id: "example/extra:free", ...text, pricing: { prompt: "0", completion: "0", request: "1e-400" } },
  { id: "openrouter/free", ...text, pricing: { prompt: "0", completion: "0" } },
];
const vercelText = { type: "language", modalities: { input: ["text"], output: ["text"] } };
const vercelRows = [
  { id: "example/chat", ...vercelText, pricing: { input: "0", output: "0", input_cache_read: "0" } },
  { id: "example/paid", ...vercelText, pricing: { input: "0", output: "0.000001" } },
  { id: "example/credits", ...vercelText, pricing: { input: "2e-7", output: "0", freeTier: true } },
  { id: "vmc/example", ...vercelText, pricing: { input: "0", output: "0" } },
];
async function fixture(url, options) {
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "error");
  assert.equal(new Headers(options.headers).has("Authorization"), false);
  if (url === "https://openrouter.ai/api/v1/models") return Response.json({ data: openrouterRows });
  assert.equal(url, "https://ai-gateway.vercel.sh/v1/models");
  return Response.json({ data: vercelRows });
}

test("discovery uses fixed public endpoints and keeps paid, unknown and selector listings distinct", async () => {
  const catalog = await discoverGatewayCatalog({ fetcher: fixture });
  const listing = (model) => cloudListing(catalog, model, Date.now());
  assert.equal(catalog.models.length, 9);
  assert.equal(listing(openrouterModel).pricing, "listed_zero");
  assert.equal(listing(vercelModel).pricing, "listed_zero");
  assert.equal(listing("openrouter/example/future:free").pricing, "unknown");
  assert.equal(listing("openrouter/example/unexpected:free").pricing, "unknown");
  assert.equal(listing("openrouter/example/extra:free").pricing, "paid");
  assert.equal(listing("vercel-ai-gateway/example/credits").pricing, "paid");
  assert.equal(listing("openrouter/openrouter/free").fixedModel, false);
  assert.equal(listing("vercel-ai-gateway/vmc/example").fixedModel, false);
  const partial = await discoverGatewayCatalog({ selected: new Set([vercelModel]), fetcher(url, options) {
    return url.includes("openrouter") ? new Response("", { status: 503 }) : fixture(url, options);
  } });
  assert.deepEqual(partial.sources.openrouter, { status: "unavailable" });
  assert.deepEqual(partial.models.map(({ model }) => model), [vercelModel]);
  assert.equal(cloudListing(catalog, openrouterModel, Date.now() + catalogMaxAgeMs), null);
});

test("cloud discovery cannot authorize models without fresh pricing, explicit account review and a quota", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-cloud-catalog-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const file = join(dir, "policy.json"), now = Date.now();
  const catalog = await discoverGatewayCatalog({ fetcher: fixture });
  const review = {
    accountScope: true, dataRetention: true, quota: true, effectiveToolPolicy: true,
    commercialUse: true, enforcedZeroCost: true, expires: now + catalogMaxAgeMs * 2,
  };
  const verification = { authentication: true, eligibility: true, noCharge: true, gatewayFallbacksDisabled: true };
  const routes = [
    { id: "free", model: openrouterModel, review },
    { id: "no-review", model: vercelModel, review: { ...review, enforcedZeroCost: false } },
    { id: "paid", model: "vercel-ai-gateway/example/paid", review },
    { id: "unknown", model: "openrouter/example/future:free", review },
    { id: "selector", model: "openrouter/openrouter/free", review },
    { id: "no-daily-quota", model: vercelModel, review, dailyRequests: undefined },
  ].map((route) => ({
    authentication: "api-key", cost: "free", languages: ["fa"], tasks: ["chat"],
    priority: 1, maxOutputTokens: 20, dailyRequests: 1, verification, ...route,
  }));
  const config = {
    dailyTokens: 4096, dailySpendMicros: 0, cloudCatalog: catalog, routes,
    catalog: { models: [...new Set(routes.map(({ model }) => model))].map((key) => ({
      key, available: true, input: "text+image", contextWindow: 512,
    })) },
  };
  await writeFile(file, JSON.stringify(config), { mode: 0o600 });
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const registry = createModelRegistry(db, await loadModelPolicy(file, { requireReview: true }), { evidence: "simulated" });
  assert.deepEqual(registry.inspect().routes.filter(({ eligible }) => eligible).map(({ id }) => id), ["free"]);
  assert.equal(registry.inspect().routes.find(({ id }) => id === "paid").catalogPricing, "paid");
  assert.equal(registry.reserve("سلام", new Set(), "سلام", { capability: "vision" }).error, "no_model");
  const reserved = registry.reserve("سلام", new Set());
  assert.equal(reserved.route.id, "free");
  registry.finish(reserved, "completed", { input: 1, output: 1, total: 2 });
  assert.equal(registry.reserve("سلام", new Set()).error, "route_quota");
  assert.equal(registry.inspect(now + catalogMaxAgeMs + 1000).routes[0].eligible, false);
  const closed = await (async () => {
    await writeFile(file, JSON.stringify({ ...config, cloudCatalog: undefined }));
    return loadModelPolicy(file, { requireReview: true });
  })();
  assert.ok(closed.routes.every(({ eligible }) => !eligible));
});

test("a streaming quota event preserves emitted text and exposes only its structured error code", async () => {
  const upstream = Readable.from([
    Buffer.from('event: response.output_text.delta\ndata: {"delta":"سلام"}\n\n'),
    Buffer.from('event: error\ndata: {"code":"rate_limit_exceeded","message":"private provider body"}\n\n'),
  ]);
  const deltas = [];
  const { result } = await readGatewayChatStream(upstream, "test-token", performance.now(), (text) => deltas.push(text));
  assert.deepEqual(deltas, ["سلام"]);
  assert.deepEqual(result, { error: { code: "rate_limit_exceeded" } });
});
