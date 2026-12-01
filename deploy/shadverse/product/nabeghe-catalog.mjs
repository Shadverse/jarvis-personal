import { pathToFileURL } from "node:url";
export const nabegheEndpoint = "https://nabegheapi.ir/v1";

export const economyModel = "nabeghe/cheap";
export const economyBudgetRials = 100_000;
export const economyBlockers = Object.freeze([
  "provider_alias_pool_unverified",
  "provider_enforced_tariff_ceiling_unverified",
  "end_to_end_chat_receipt_unverified",
]);
const modelId = /^[a-z0-9][a-z0-9_.:-]{0,62}\/[a-z0-9][a-z0-9_.:/-]{0,85}$/iu;
const tariffField = /^[a-z][a-z0-9_]{0,39}$/u;
const rate = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

function projection(value) {
  if (rate(value)) return value;
  if (!value || Array.isArray(value) || typeof value !== "object") return null;
  const fields = Object.entries(value);
  return fields.length > 0 && fields.length <= 20 &&
    fields.every(([key, amount]) => tariffField.test(key) && rate(amount))
    ? Object.fromEntries(fields.sort(([a], [b]) => a.localeCompare(b))) : null;
}

export async function inspectNabegheCatalog(credential, models = [], request = fetch) {
  if (typeof credential !== "string" || !/^sk-nabegheapi-[A-Za-z0-9_-]{8,240}$/u.test(credential))
    throw Error("Provide the existing Nabeghe key through private standard input.");
  if (!Array.isArray(models) || models.length > 40 || models.some((id) => typeof id !== "string" || !modelId.test(id)))
    throw Error("Invalid model identifiers.");
  const response = await request(nabegheEndpoint + "/models", {
    method: "GET", headers: { Authorization: "Bearer " + credential, Accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error("Authenticated Nabeghe catalog returned HTTP " + response.status + ".");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw Error("Nabeghe catalog exceeded the response limit.");
    chunks.push(chunk);
  }
  const catalog = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!Array.isArray(catalog?.data)) throw Error("Nabeghe catalog format could not be verified.");
  return {
    model: economyModel,
    dispatchEnabled: false,
    blockers: [...economyBlockers],
    listed: [...new Set([economyModel, ...models])].map((id) => {
      const matches = catalog.data.filter((row) => row?.id === id);
      return {
        id,
        present: matches.length === 1,
        pricing_rial_per_mtok: matches.length === 1 ? projection(matches[0].pricing_rial_per_mtok) : null,
      };
    }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let credential = "";
    for await (const chunk of process.stdin) {
      credential += chunk.toString("utf8");
      if (credential.length > 512) throw Error();
    }
    const result = await inspectNabegheCatalog(credential.trim(), process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
  } catch {
    // Network and parsing errors can include provider-controlled or credential-bearing text.
    console.error("Authenticated Nabeghe catalog could not be read. Alias remains closed.");
    process.exitCode = 1;
  }
}
