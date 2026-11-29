# SHADVERSE JARVIS development checkpoint

Branch `feature/shadverse-product-recovery`. Reviewed Phase IV base `992ad54e7eaded8d7d44afba96fef903c1bfe358`. The remote matched this revision before implementation. The most recent commit that updates this checkpoint is the continuation revision. Its exact hash can be obtained with `git log -1 --format=%H -- DEVELOPMENT_CHECKPOINT.md` after fetching the branch. On continuation, verify the remote head and read this document's history for any later updates.

## Completed scope and decisions

- Consolidated architecture, existing acceptance and all 17 capability classifications in [the master specification](MASTER_PRODUCT_SPEC.md). Prior [Creator decisions](CREATOR_DECISIONS.md) remain authoritative.
- Added shared owner-scoped private skill discovery, factory, memory, library, local execution, evolution, versioning, approval, recipe export/import, owner feedback and rollback. The new SQLite tables are additive. Recovery copies clear approvals and retain version history.
- Phase II adds local periodic-pattern and correction-cue discovery, evidence replay to create/evolve drafts, duplicate detection, version diffs, structured latest outcome by version, relevance and time-bounded approval. Persian requests from chat or speech open a scoped consent view.
- Persistent user intelligence supports eight categories and an owner-controlled confirmed/inferred distinction. Source classes are opt-in per retrospective request. Enabled confirmed terms can influence local relevance only.
- Added the next locally executable voice slice: a passive Persian browser-support check independent of paid models, actual capture or playback. Real provider and physical-device gates remain.
- Existing OpenClaw inventory, managed zero-cost routing, provider configuration, browser voice and commercial control paths remain. Skill execution keeps the same owner and active session and does not dispatch AI/tool calls.

- Phase III adds saved inference review with source provenance and timestamps, plus durable owner-scoped adaptive evidence revocation. Changed, opted-out or revoked sources invalidate dependent inference views. Existing memory records are preserved.
- New read-only briefs have private run IDs, timestamps, version references, editable per-run outcomes, and an optional paginated timeline. Version comparisons and improvement proposals include reported outcomes. Edited guidance requires a new explicit approval.
- The Persian browser readiness check now adds microphone permission reporting, iPhone Safari steps and a text fallback. Physical-device verification and end-to-end acceptance remain pending.

- Phase IV adds owner retention with isolated cleanup and distinct expired totals. Scoped replacement evidence and per-run improvement proposals create inactive versions.
- Added authenticated tenant/session-bound tool preflight, single-use confirmation, audit and cancellation. The server supplies no executor and denies every tool execution; a deterministic count adapter is possible only via explicit local test injection.

## Verification and open gates

Phase IV passed the complete product suite of 57 cases with no failures or skips, including Nginx and two isolated tenant processes. The initial focused mobile run timed out on the replacement checkbox because the associated RTL label intercepted its pointer target. Retesting through the actual label verified the checked state and saved the inactive draft. The updated lifecycle suite independently passed retention, exact-version denial, consent withdrawal, loss of session during the mock, cancellation and rollback. The product service denied tool execution even for an approved version and the test allowlisted tool.


Phase III completed the full local regression with 41 passes and no failures or skips. On the first full run, 40 of 41 passed. The Vision fixture observed the cancellation HTTP response before the upstream socket-close notification. The isolated rerun passed. The corrected fixture waits for both events, with no Vision runtime changes. The full Nginx and ingress group passed three times in isolation (four cases per run) and in the full regression without the Phase II startup refusal recurring.


The Phase II product build passed. The 39-case regression run passed 38 cases and initially hit a loopback connection refusal during Nginx fixture startup. Nginx passed in isolation, and all 13 focused adaptive, voice, tenancy, ingress and recovery cases passed after increasing only the fixture's readiness wait. The source package includes both continuity documents. The test command from the product directory is below. Set `NGINX_TEST_BINARY` to a trusted local Nginx binary.

```bash
node build.mjs
NGINX_TEST_BINARY="$NGINX_TEST_BINARY" node --test tests/*.test.mjs
```

- Local synthetic evidence covers lifecycle, owner/tenant isolation, consent revocation, version conflicts, safe import, restart persistence, copied recovery and Persian mobile workspace. See [personal skill tests](deploy/shadverse/product/tests/personal-skills.test.mjs) and [separate customer runtimes](deploy/shadverse/product/tests/customer-runtime.test.mjs).
- Live acceptance remains pending for secure ingress and rollback on staging, encrypted storage, exact no-cost account/model, Persian inference and physical iPhone voice. Release and financial activation remain governed by existing approval conditions. [Live acceptance queue](LIVE_ACCEPTANCE_QUEUE.md)
- OpenRouter handoff stays in [controlled activation](deploy/shadverse/product/LIVE_ACTIVATION.md). Require a verified isolated OpenClaw runtime with no automatic billing or paid fallback, a named current `:free` model, exact account/region/license/retention/quota evidence and the no-inference preflight before one authorized synthetic Persian streaming check. Credentials remain operator-owned.
- Development and live readiness scores remain 59/100 and 0/100 under the previous rubric. Local skill coverage extends the audited matrix without adding unassigned rubric points.

## Exact next slice

Continue from `skill-tool-boundary.mjs` and the installed-skill inventory. Before any real tool connector, require independent review of isolated runtime identity and credential custody, verified adapter/version and parameter pins, deny-all egress by default, enforceable resource limits and interruption, and tenant-safe audit. Then obtain separate live authorization for one nonmutating tool. Keep OpenClaw, provider and physical iPhone acceptance as separate gates.
