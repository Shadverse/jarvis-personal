# SHADVERSE JARVIS development checkpoint

Branch `feature/shadverse-product-recovery`. Reviewed Phase V base `3a0b0bce9681e9faa845a6dce246e7fa9f15f2cc`. Phase VI continued from verified Phase V head `ea69098b1bf4de9c9f3ea4e14c5d2ae76fb1e9fd`. Phase XIV continued from verified Phase XIII head `e546b213453d7086ccc0dc0224ba2cbae68913d0`. Phase XV continued from verified Phase XIV head `68523efbed6b498974d54ca429e94bffeb2d45ac`. The remote matched the verified starting revisions. The most recent commit that updates this checkpoint is the continuation revision. Its exact hash can be obtained with `git log -1 --format=%H -- DEVELOPMENT_CHECKPOINT.md` after fetching the branch. On continuation, verify the remote head and read this document's history for any later updates.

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

- Phase XIV wires optional FFmpeg media editing, timed Persian video captions and English/Persian Tesseract OCR to the existing private Workspace and Studio. Explicit OCR results become searchable by the owner. The conversation preview combines consented memory with approved skill recommendations, and a Persian relative reminder command produces a single-use, state-checked action plan. Real outputs and synthetic evidence are available in the [Phase XIV review](deploy/shadverse/product/review/phase-xiv/README.md). The default-deny private skill boundary and provider-disabled generation remain in force.

- Phase XV applies shared SHADVERSE colors, typography, glass, focus and state treatments to the existing frontend. Gate and assistant use a passive portrait, while voice keeps independent particle motion in the existing WebGL/Canvas renderer and Web Audio pipeline. The stylized contours use geometric light and trace points with the existing generic CC0 buffer. The browser review uses disposable accounts and synthetic data. [Phase XV visual candidate](deploy/shadverse/product/review/phase-xv/README.md)

- Phase XVI applied the approved assistant composition and shared Crystal Glass design system across the product. The Creator approved the master visual DNA at `81ce536cddf22e43386e819b9d3df5528a8facb5`.
- The final luxury pass preserved the approved layout, environment and face artwork. It refined landmark-preserving particle motion, audio envelopes, optical materials and Persian labels. [Master visual DNA](deploy/shadverse/product/MASTER_VISUAL_DNA.md) · [Review evidence](deploy/shadverse/product/review/final-luxury/README.md)

## Verification and open gates

The final luxury candidate awaits Creator visual approval. Verification uses an isolated Chromium instance with synthetic accounts. The review separates local browser results from physical-device animation, voice and staging acceptance. [Final verification](deploy/shadverse/product/review/final-luxury/verification.md)

Phase XV passed the build and all 62 product tests with zero failures, cancellations or skips in an isolated serial run, including the required local media/OCR fixture and Nginx. An initial layout defect let the footer cover the Persian voice readiness summary. It was corrected and the speech test then passed in isolation. A later concurrent capture and regression run hit the speech fixture's 20-second ceiling. The final serial suite passed that case in 7.24 seconds. Chromium visual review covered five widths, four animated poses, audio response and Canvas 2D. The independent legacy harness passed 24 Persian viewport checks plus English, keyboard height, portable preview, synthetic microphone cleanup and offline rendering. Creator visual acceptance remains pending.

Phase XIV passed the build and all 62 product regression tests with zero failures or skips, including real local FFmpeg/Tesseract outputs, Chromium, Nginx, scoped data, cancellation, rollback and zero-spend controls. The conditional worker fixture was explicitly required for this run. Early focused trials exposed FFmpeg font/thread assumptions and missing Tesseract output-profile files; the verified path uses the installed font file, bounded filters and explicit TSV output. The candidate remains local and unsigned.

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

After final Creator visual approval and separate staging authorization, verify the exact Ubuntu 24.04 core deployment with synthetic state, encrypted storage, isolation, ingress and rollback. Qualify the optional local workers individually, with filesystem policy, pinned language assets, CPU/RAM telemetry and temporary-state cleanup. Keep generative media, provider-assisted learning, OpenRouter, physical-device voice and an eventual isolated read-only OpenClaw skill trial as separate acceptance tracks. [Worker prerequisites](deploy/shadverse/product/LOCAL_MEDIA_AND_OCR.md) · [Skill runtime prerequisites](deploy/shadverse/product/SKILL_SECURITY_READINESS.md)

## Business Intelligence and private staging checkpoint

The business candidate continues from the verified luxury source revision. The new dashboard uses private organizations, ledger and operational reporting, deterministic Persian routing, explicit local ingestion and the existing memory, project, skill and entitlement boundaries. See the [functionality](deploy/shadverse/product/BUSINESS_INTELLIGENCE.md), [release readiness](deploy/shadverse/product/BUSINESS_RELEASE_READINESS.md) and [review evidence](deploy/shadverse/product/review/business-release/README.md). Physical-device, approved provider and private deployment acceptance remain separate.

The local private staging candidate passed 64 product tests, both final business cases including copied recovery, 24 independent Persian visual checks and the 74-screen master Chromium run. The reproducible source archive uses 3ab2fe66b4984c651b9b050ee5bac3c49e4075af. The next operational step is a separately authorized private staging rehearsal with copied state, ingress and rollback verification. Keep external source connections, inference and real billing closed during the rehearsal.

## Final dashboard design checkpoint

The Personal & Business Intelligence Dashboard now carries the approved desktop and mobile Crystal Glass design. Its commands, financial chart, reports, recent records, project tasks, alerts and source panels use the existing owner-scoped product capabilities. Creator administration and its routes were left unchanged. The regular private staging checks still apply. Build deployment artifacts from the new source revision. [Browser captures and verification](deploy/shadverse/product/review/business-dashboard/README.md)

## Private staging release package

The approved application revision 09a40afdb99b55909efeecae1177dab1acf8d531 is frozen in the reproducible release jarvis-private-20261130-09a40afdb99b. The source and runtime archives matched across two builds. Seven targeted release, tenant and Gateway admission tests passed. The extracted runtime passed local provenance, authorization and recovery checks. The next step is the authorized operator's private staging cutover. No live provider, staging server or payment was activated. [Release and operator handoff](deploy/shadverse/product/review/private-release-20261130/README.md)

## Product unification correction candidate

Authenticated pages share the route registry, header and navigation. The correction also adds quick ledger entry, a focused Vision preview, research and subscription presentation and a direct project action for meetings. Existing gates remain in force. Google account linking, live integrations and physical-device acceptance remain separate. [Interaction matrix and limitations](deploy/shadverse/product/review/product-unification/ACCEPTANCE.md)

The unification candidate passed the final 64-test product regression and 24 independent Persian visual checks. Eighty browser captures, the interaction inventory, and reproducible archives are attached in the [unification review](deploy/shadverse/product/review/product-unification/README.md). Creator visual acceptance, external integrations and device verification remain pending.

## Creator visual correction

The Creator rejected the unification build at `a0939c9777991e136b5c360f541f21fb728c32ed`. This correction applies the existing Crystal Glass visual system to a more compact Persian Gate and uses the document as the shared scroll surface. The mobile navigation drawer retains its own modal scroll. Business Intelligence keeps the same calculations and authorization while moving quick entry and its amount field together. The file-import form fits the 320 px viewport. The approved JARVIS artwork and rendering code are unchanged.

The local Chromium layout review checked 162 route and interaction states at 320, 375, 390, 430, 768 and 1440 px. The strict run found no horizontal spill, clipped visible controls or nested content scrollers in the exercised states. Local verification uses isolated synthetic accounts and data. See [before-and-after captures and verification](deploy/shadverse/product/review/creator-visual-correction/README.md).

The continuation point is Creator review of the visual and usability gates. Physical-device acceptance and live integrations are separate. This checkpoint has no deployment.

## Nabeghe paid admission

Creator approved the visual baseline `a8b58dbe2e784c9a54193ca745a30d4233e1813b`. The candidate adds manual Creator-only Nabeghe text admission through the existing OpenClaw credential boundary. Scope-specific UTC budget reservations and usage reconciliation are transactional in SQLite. Duplicate request IDs and unresolved charges cannot trigger another billable dispatch. The Persian dashboard separates metered-token costs from reservations and provider invoices.

The local 67-case product suite passed. A final targeted Chromium and HTTP run passed the paid budget form, account and CSRF boundaries, token reconciliation, budget cutoff and emergency cancellation with a synthetic Gateway. The server's previously reported Persian success is separate from live verified billing admission. The candidate holds paid dispatch until exact runtime and tariff verification and a Creator budget approval. [Private staging and code-only rollback](deploy/shadverse/product/NABEGHE_STAGING.md)

## Nabeghe economy preparation

This release is based on the deployed Nabeghe source `87708e5cd5799e0ae25cc6c464271a12a957cb12`. It keeps `nabeghe/cheap` closed, adds a metadata-only authenticated catalog reader and exercises a cumulative 100,000 IRR experiment ledger with synthetic evidence. Live activation requires an enforceable alias pool and tariff ceiling and authoritative chat receipts. The existing OpenResponses path cannot provide those guarantees. [Economy evidence and deployment](deploy/shadverse/product/NABEGHE_ECONOMY.md)

## Creator-only Nabeghe integration smoke

The one-shot test is separate from the closed economy production route. It reuses the existing provider credential and acquires a durable SQLite singleton before one HTTPS dispatch from the Creator administration UI. The test stores available receipt evidence without writing chat history. Local regression uses a synthetic transport. The actual provider debit and underlying alias behavior remain subject to provider evidence. [Operation and recovery](deploy/shadverse/product/NABEGHE_WEB_SMOKE.md)

## Creator-only Nabeghe main chat

The Creator reported a successful live one-shot web smoke on `bc6557cbd40985ac4c7889a16ebb12c421c14140`. It returned HTTP 200, a Persian response, `qwen/qwen3.7-flash` and 34 tokens. The reported evidence contains no charge. The dynamic alias remains closed for general chat. The main composer now supports a separately admitted exact model with an immutable experiment budget, authenticated tariff comparison, per-request reservation, `_nabeghe` receipt settlement and emergency stop. Prior smoke matching, exact-model chat, conversation continuity and opt-in memory use are locally tested against deterministic fixtures. No new paid or server inference was run.

The next operational checkpoint is to obtain the previous billing evidence and raw receipt, verify the authenticated fixed-model tariff and provider-enforced cumulative cap, then use the closed-by-default package and catalog-only preflight. See [Creator live chat operations](deploy/shadverse/product/NABEGHE_CHAT.md).

## Creator-only immediate economy chat

Creator deferred authenticated tariffs, receipt reconciliation and provider-side hard-cap verification. The local economy mode is separate from the verified fixed-model mode. It admits the recorded smoke owner through the main chat's manual paid selector, uses the new private key, and consumes a fixed operator-selected allocation for each outbound attempt against the persistent 100,000 IRR local ledger. The resulting evidence labels the actual provider charge as unknown. The Creator's consent, history, private memory, emergency stop and customer isolation remain in place. The provider can debit a different amount. See [Creator economy chat activation](deploy/shadverse/product/NABEGHE_LOCAL_CHAT.md).

## iPhone voice and selected-model routing

The voice session requests microphone permission from the existing tap, releases its permission stream before recognition and checks authenticated Guardian admission. It prefers on-device Persian when available, offers explicitly consented browser recognition and provides a keyboard dictation or text fallback. Local Persian playback has a direct-tap replay when needed. The selected model, saved thread, opt-in memory and per-turn paid confirmation now carry through voice without modifying the approved identity. Physical iPhone Safari, iPhone PWA and Android acceptance remain pending. Follow [iPhone and cross-browser Persian voice](deploy/shadverse/product/IOS_VOICE.md).

## Continuous Persian voice with barge-in

The unified iPhone package adds a Creator-only optional Nabeghe speech path with consent, bounded local PCM capture, voice activity detection, echo-cancelled simultaneous capture and playback, paid chat confirmation, private synthesis permits, a persistent local quote ledger and real mic and playback levels for the approved renderer. It leaves speech providers closed by default and preserves explicit device speech and keyboard fallback. Nabeghe has not confirmed the exact Gemini or ElevenLabs mapping, approved masculine Iranian voice, tariff and account quote contract. Physical-device voice quality and latency remain pending. See [continuous Persian voice](deploy/shadverse/product/DUPLEX_VOICE.md).
