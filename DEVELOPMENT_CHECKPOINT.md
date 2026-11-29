# SHADVERSE JARVIS development checkpoint

Branch `feature/shadverse-product-recovery`. Reviewed base `acb5e444f16f0b627e367dbeb8d69dd8dc25f23c`. The most recent commit that updates this checkpoint is the continuation revision. Its exact hash can be obtained with `git log -1 --format=%H -- DEVELOPMENT_CHECKPOINT.md` after fetching the branch. On continuation, verify the remote head and read this document's history for any later updates.

## Completed scope and decisions

- Consolidated architecture, existing acceptance and all 17 capability classifications in [the master specification](MASTER_PRODUCT_SPEC.md). Prior [Creator decisions](CREATOR_DECISIONS.md) remain authoritative.
- Added shared owner-scoped private skill discovery, factory, memory, library, local execution, evolution, versioning, approval, recipe export/import, owner feedback and rollback. The new SQLite tables are additive. Recovery copies clear approvals and retain version history.
- Existing memory and identity gates remain. No background profiling, inferred identity, customer data transfer or real provider use. Historical evidence selection is explicit and revisions preserve source provenance.
- Existing OpenClaw inventory, managed zero-cost routing, provider configuration, browser voice and commercial control paths remain. Skill execution keeps the same owner and active session and does not dispatch AI/tool calls.

## Verification and open gates

The focused product suite passed 37 tests, with zero failures and zero skips. The product build and local Nginx candidate passed. The source package includes both continuity documents. Repacking the previous revision retained its exact published archive checksum. The test command from the product directory is below. Set `NGINX_TEST_BINARY` to a trusted local Nginx binary.

```bash
node build.mjs
NGINX_TEST_BINARY="$NGINX_TEST_BINARY" node --test tests/{personal-skills,customer-runtime,auth,access-boundary,actions,workflows,memory,workspace-integration,assistant,models,gateway-catalog,persian-voice,vision,reports,credits,documents,research,meeting-audio,release,nginx-candidate}.test.mjs
```

- Local synthetic evidence covers lifecycle, owner/tenant isolation, consent revocation, version conflicts, safe import, restart persistence, copied recovery and Persian mobile workspace. See [personal skill tests](deploy/shadverse/product/tests/personal-skills.test.mjs) and [separate customer runtimes](deploy/shadverse/product/tests/customer-runtime.test.mjs).
- Live acceptance remains pending for secure ingress and rollback on staging, encrypted storage, exact no-cost account/model, Persian inference and physical iPhone voice. Release and financial activation remain governed by existing approval conditions. [Live acceptance queue](LIVE_ACCEPTANCE_QUEUE.md)
- OpenRouter handoff stays in [controlled activation](deploy/shadverse/product/LIVE_ACTIVATION.md). Require a verified isolated OpenClaw runtime with no automatic billing or paid fallback, a named current `:free` model, exact account/region/license/retention/quota evidence and the no-inference preflight before one authorized synthetic Persian streaming check. Credentials remain operator-owned.
- Development and live readiness scores remain 59/100 and 0/100 under the previous rubric. Local skill coverage extends the audited matrix without adding unassigned rubric points.

## Exact next slice

Start in `deploy/shadverse/product/personal-skills.mjs` and `web/personal-skills.js`. Add structured outcome signals and an owner-facing comparison of changes between versions. Keep feedback account- and version-scoped, inspectable and removable. Extend test coverage for older evidence across text and project scopes, then add richer recipes without external dispatch. Once local isolation is demonstrated, decide independently whether an approved OpenClaw tool-backed executor is justified. Live activation remains a separate operator task.
