# SHADVERSE JARVIS development checkpoint

Branch `feature/shadverse-product-recovery`. Reviewed Phase II base `29ef670aaeef67deec4801bda31f0a54fd36e173`. The most recent commit that updates this checkpoint is the continuation revision. Its exact hash can be obtained with `git log -1 --format=%H -- DEVELOPMENT_CHECKPOINT.md` after fetching the branch. On continuation, verify the remote head and read this document's history for any later updates.

## Completed scope and decisions

- Consolidated architecture, existing acceptance and all 17 capability classifications in [the master specification](MASTER_PRODUCT_SPEC.md). Prior [Creator decisions](CREATOR_DECISIONS.md) remain authoritative.
- Added shared owner-scoped private skill discovery, factory, memory, library, local execution, evolution, versioning, approval, recipe export/import, owner feedback and rollback. The new SQLite tables are additive. Recovery copies clear approvals and retain version history.
- Phase II adds local periodic-pattern and correction-cue discovery, evidence replay to create/evolve drafts, duplicate detection, version diffs, structured latest outcome by version, relevance and time-bounded approval. Persian requests from chat or speech open a scoped consent view.
- Persistent user intelligence supports eight categories and an owner-controlled confirmed/inferred distinction. Source classes are opt-in per retrospective request. Enabled confirmed terms can influence local relevance only.
- Added the next locally executable voice slice: a passive Persian browser-support check independent of paid models, actual capture or playback. Real provider and physical-device gates remain.
- Existing OpenClaw inventory, managed zero-cost routing, provider configuration, browser voice and commercial control paths remain. Skill execution keeps the same owner and active session and does not dispatch AI/tool calls.

## Verification and open gates

The Phase II product build passed. The 39-case regression run passed 38 cases and initially hit a loopback connection refusal during Nginx fixture startup. Nginx passed in isolation, and all 13 focused adaptive, voice, tenancy, ingress and recovery cases passed after increasing only the fixture's readiness wait. The source package includes both continuity documents. The test command from the product directory is below. Set `NGINX_TEST_BINARY` to a trusted local Nginx binary.

```bash
node build.mjs
NGINX_TEST_BINARY="$NGINX_TEST_BINARY" node --test tests/{adaptive-intelligence,personal-skills,customer-runtime,auth,access-boundary,actions,workflows,memory,workspace-integration,assistant,models,gateway-catalog,persian-voice,vision,reports,credits,documents,research,meeting-audio,release,nginx-candidate}.test.mjs
```

- Local synthetic evidence covers lifecycle, owner/tenant isolation, consent revocation, version conflicts, safe import, restart persistence, copied recovery and Persian mobile workspace. See [personal skill tests](deploy/shadverse/product/tests/personal-skills.test.mjs) and [separate customer runtimes](deploy/shadverse/product/tests/customer-runtime.test.mjs).
- Live acceptance remains pending for secure ingress and rollback on staging, encrypted storage, exact no-cost account/model, Persian inference and physical iPhone voice. Release and financial activation remain governed by existing approval conditions. [Live acceptance queue](LIVE_ACCEPTANCE_QUEUE.md)
- OpenRouter handoff stays in [controlled activation](deploy/shadverse/product/LIVE_ACTIVATION.md). Require a verified isolated OpenClaw runtime with no automatic billing or paid fallback, a named current `:free` model, exact account/region/license/retention/quota evidence and the no-inference preflight before one authorized synthetic Persian streaming check. Credentials remain operator-owned.
- Development and live readiness scores remain 59/100 and 0/100 under the previous rubric. Local skill coverage extends the audited matrix without adding unassigned rubric points.

## Exact next slice

Continue from `adaptive-analysis.mjs`, `personal-skills.mjs` and the private profile. Add inspectable evidence drilldown for saved inferences and an optional scoped timeline of individual run outcomes. Keep the local analyzer interface provider-independent and require consent before any future inference. Live Persian quality and iPhone voice remain separately gated. The next locally executable voice slice is a reviewed native-device status checklist with actionable fallback guidance.
