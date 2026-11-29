# SHADVERSE JARVIS development checkpoint

Branch `feature/shadverse-product-recovery`. Reviewed Phase V base `3a0b0bce9681e9faa845a6dce246e7fa9f15f2cc`. Phase VI continued from verified Phase V head `ea69098b1bf4de9c9f3ea4e14c5d2ae76fb1e9fd`. The remote matched each starting revision before implementation. The most recent commit that updates this checkpoint is the continuation revision. Its exact hash can be obtained with `git log -1 --format=%H -- DEVELOPMENT_CHECKPOINT.md` after fetching the branch. On continuation, verify the remote head and read this document's history for any later updates.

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

- Phase V adds per-approval grants, dispatch and publication revalidation, one outstanding ticket per owner, bounded fixture execution, cancel draining, redacted audit correlation and fail-closed audit writes. The review separates fixed local defects from OS isolation, credential custody and audit blockers. [Skill security review](deploy/shadverse/product/SKILL_SECURITY_READINESS.md)

- Phase VI adds a persistent, reversible, owner-only context suggestion window. It applies to eligible notes and earlier questions, keeps explicit note sharing and export available, and leaves underlying data intact. Provider-assisted learning and actual Persian inference remain pending. The build and all three focused application, memory and workspace cases passed.

- Phase VII surfaces passive microphone, camera and screen API readiness together. Permission queries never request capture. Screen sharing still requires the browser picker and unavailable screen capture points to a screenshot upload. Four focused voice, device and Vision fixtures passed. OS features and physical acceptance remain device-dependent.

- Phase VIII improves local Persian spreadsheet analysis with grouped thousands, Unicode negative signs and decimal parsing. Invalid numeric grouping remains text. The two document and Vision cases passed. OCR, actual multimodal inference and provider admission remain open.

- Phase IX adds private UTF-8 minutes from closed meetings with manual provenance, source references and review status. The export works on the standard Node runtime without the optional Office worker and excludes transcript text. Four focused document, audio, workflow and research cases passed. Provider-backed research, transcription and diarization remain gated.

- Phase X adds a completed-assets view within the existing Studio and labels reports with their current owned source name. Downloads and job controls retain the same authorization. The build and five Studio/document cases passed. No media generator or editing provider was activated.

- Phase XI reports active monthly and annual test assignments per tier, excluding expired and suspended memberships. Historical assignment counts and unavailable real revenue remain distinct. The build and five account, credit, reporting and isolation cases passed.

- Phase XII passed the complete product regression of 61 tests on Node v24.22.3. The package built twice with the same SHA-256 and rebuilt from its extracted archive with bundled-source provenance. See the [functional completion matrix](deploy/shadverse/product/MASTER_FUNCTIONAL_COMPLETION.md).

- Phase XIII produced real Chromium review captures from a synthetic account. The visual harness passed at five widths and exercised WebGL animation states, bundled-audio response, Canvas 2D and reduced motion. Creator visual approval is pending. [Visual review](deploy/shadverse/product/review/master-functional-preview/README.md)

## Verification and open gates

Phase V passed the product build and complete product regression with 61 passes, zero failures and zero skips, including Nginx and the isolated customer runtimes. Four additional lifecycle cases cover same-version reapproval, stale grants, consent withdrawal before dispatch, ticket replay, owner and tenant substitution, extra arguments, cancellation draining, deadlines, legacy audit redaction and audit-write failures. Three focused cases also failed on the unchanged Phase IV implementation as expected. Live execution, external inference and physical-device voice acceptance remain pending.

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

The next operational action, under separate authorization, is to validate an isolated runtime with synthetic state and gather evidence for service identity, credential custody, deny-all egress, resource enforcement, revocation, cancellation and independent audit. Verify that the runtime cannot reach shared Gateway owner authority. Only after that evidence is approved, authorize one named read-only OpenClaw tool trial. Keep OpenRouter zero-cost admission and physical iPhone voice as separate acceptance tracks. [Readiness requirements](deploy/shadverse/product/SKILL_SECURITY_READINESS.md)
