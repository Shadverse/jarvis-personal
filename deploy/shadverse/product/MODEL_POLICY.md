# SHADVERSE JARVIS Creator model policy

Managed orchestration is an opt-in for private staging. The unmanaged Creator chat bridge is closed by default and available only for explicitly enabled synthetic HTTP loopback reviews. External origins require managed admission. Managed mode accepts a metadata-only JSON file by absolute path, owned by the service account with mode 0600. Provider authentication and credentials stay within the Creator’s OpenClaw runtime.

Export the catalog on the authorized OpenClaw host with `openclaw models list --agent main --json`. Put that JSON object under `catalog` in the policy. SHADVERSE reads only the discovered model key, modalities, context window and availability. Catalog discovery alone grants no route permission.

For OpenRouter and Vercel AI Gateway run `node gateway-catalog.mjs [exact-model-keys...]` from the product directory. Discovery uses the public catalog only. For an approved route add the selected discovery output as `cloudCatalog`, and retain the separately discovered OpenClaw inventory under `catalog`. The router requires current zero pricing for the exact text model, an explicit daily request ceiling, `api-key` and positive evidence recorded as `review.commercialUse` and `review.enforcedZeroCost`. The snapshot expires after 24 hours. [Activation and provider gates](LIVE_ACTIVATION.md)

A closed starting policy:

```json
{
  "dailyTokens": 100000,
  "dailySpendMicros": 0,
  "catalog": { "models": [] },
  "routes": []
}
```

Add entries with the following fields after reviewing the selected model:

| Field | Values |
| --- | --- |
| `id` | Distinct lowercase route ID, such as `local-chat`. |
| `model` | Exact OpenClaw catalog key, including the provider prefix. |
| `authentication` | `local`, `codex`, `siwc` or `api-key`. Metadata only. |
| `cost` | `free`, `paid` or `unknown`. Free routes use zero-cost admission. The exact Nabeghe route has a separate, manual-only paid admission. |
| `languages` | `fa` and/or `en`. Register Persian after confirming support. |
| `tasks` | `chat`, `analysis`, `code` and/or `translation`. |
| `priority` | Integer 0–1000, lower first within the same task match. |
| `maxOutputTokens` | Integer 1–2048. Sent as the documented OpenResponses output limit. |
| `review` | `accountScope`, `dataRetention`, `quota` and `effectiveToolPolicy` must be true on Creator and customer text routes. `expires` is the review expiry in UTC epoch milliseconds. |
| `dailyRequests` | Optional per-route UTC-day ceiling. Ambiguous attempts consume a request. |
| `allowedPlans` | Required for customer text. A nonempty list of `free`, `pro`, `ultra`. Creator text is independent of commercial tiers. |
| `verification` | Boolean fields `authentication`, `eligibility`, `noCharge` and `gatewayFallbacksDisabled`. All must be true before admission. |

Verify the exact provider grant and whether the account can incur usage charges before setting the verification fields. Current account eligibility cannot be inferred from a ChatGPT plan name or an installed credential. OpenClaw documents Codex authorization, eligible Sign in with ChatGPT and separately billed Platform API authentication. For Ollama, verify the approved local endpoint, model and operation on the isolated Creator host. Check agent tools, retries and model fallbacks on that same runtime before attesting to zero cost. Unknown-cost routes remain held. Paid Nabeghe admission additionally requires an independently verified runtime and a Creator budget bound to the reviewed pricing. [Nabeghe staging](NABEGHE_STAGING.md) [OpenClaw authentication](../../../docs/providers/openai/authentication.md) · [OpenResponses model override](../../../docs/gateway/openresponses-http-api.md)

On private staging, export `JARVIS_MODEL_POLICY_FILE` and start the SHADVERSE product with its existing Creator Gateway configuration. In Creator administration, inspect route availability, observed health and usage, and pause or resume eligible routes. `GET /api/models` reads the same view. `POST /api/models` requires the existing Creator session, product origin and CSRF token and accepts only `{ "id": "...", "paused": true }` or its resume form. Route and provider pause operations do not alter authentication or approve billing. The same Creator-only endpoint exposes explicit paid-budget approval and emergency stop separately.

Persian character input selects Persian-compatible routes. Leading task verbs select the task, with chat routes eligible as general alternatives. SHADVERSE sends the server-selected model override to the existing `main` agent, retaining its stable conversation key. Automatic fallback is limited to one alternate after OpenClaw’s exact pre-admission model rejection. Ambiguous dispatch or response failures are not retried.

The ledger contains route IDs, model keys, timestamps, state, latency and token counts. It excludes prompts, replies and secrets. The daily UTC limit reserves the discovered context window plus the requested output cap before dispatch. Measured usage settles the reservation. An unmeasured or ambiguous attempt holds its reservation for that day. A measured overrun pauses the route. OpenResponses describes its output cap as provider-dependent. Review the Gateway’s actual execution and retries before claiming a provider-enforced token cap. The ledger reports product-side admission and measured usage, not provider invoices.

For live acceptance, use the [queue](../../../LIVE_ACCEPTANCE_QUEUE.md).


Managed route metadata distinguishes text, image and multimodal input. The model inventory alone cannot verify standalone recognition or speech synthesis. Those capabilities stay unverified in the provider registry. The current product only uses its existing local Persian browser engines for speech. Vision dispatch uses a separately approved catalog and credential, as described in [Restricted vision staging](VISION_STAGING.md).

The Creator composer offers FREE FIRST, BALANCED, QUALITY and manual selection. BALANCED uses measured latency for routes that passed eligibility and task checks. QUALITY uses the operator-reviewed optional `qualityRank` from 1–1000. Manual selection requests one eligible route with a single attempt. Automatic modes and customer routes only admit verified free routes. Creator manual text can admit an explicitly approved Nabeghe route within its separate monetary limits. The Creator administration view exposes the most recent audited strategy, task, model and result. Customer connection lifecycles remain pending behind the independent tenant-runtime boundary.

F01 uses metadata only for route approval and local zero-cost estimates. Account terms, observed metering and live deployment admission stay with the operator. [Intelligence Core](INTELLIGENCE_CORE.md)
