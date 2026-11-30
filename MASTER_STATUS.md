# SHADVERSE JARVIS functional status

**Branch** `feature/shadverse-product-recovery`
**Reference baseline** `c23824d5821ddb4a260c6e13c882cc25fe5bc628`
**Active milestone** F03 Research and Creative Studio

**Creator-approved GC-01 baseline** `99a72103edeab745aa3440aa5c0535f7a098bda2`

**Verified remote baseline for live integration** `320c5619f2cfa1510453bf362f17d3e31487f5d7`

**Phase A live acceptance** PENDING. The Phase A checkpoint is on the remote branch.
**Graphics** Frozen. The current interface and isolated hologram preview are retained.

[Master development directive](MASTER_DEVELOPMENT_DIRECTIVE.md) · [P0 directive](P0_MULTIMODAL_DIRECTIVE.md) · [Upstream capability map](UPSTREAM_CAPABILITY_MAP.md)

Statuses apply to the SHADVERSE product. Upstream OpenClaw capability alone does not establish a working SHADVERSE integration.

| Phase | Capability | Status | Evidence or gap |
| --- | --- | --- | --- |
| A | Persian Gate, registration-code activation, secure session, sign-out and session revocation | VERIFIED LOCAL | Isolated product auth suite, including browser sign-in and sign-out. Production cutover is outside this evidence. |
| A | Creator-only Gateway bridge, single login, server-held token, stable conversation routing | PARTIALLY IMPLEMENTED | The product bridge exists. Local endpoint fixtures cover account isolation, credential boundaries and stable routing. |
| A | Gateway staging preflight | VERIFIED LOCAL | Against an isolated HTTP fixture, the operator command checks that the endpoint rejects an anonymous body and rejects an authenticated empty body at request validation. A response from this check is independent of live inference. |
| A | Live Persian inference and conversation continuity on the selected Creator route | BLOCKED | Historical staging evidence exists for an earlier revision. Current acceptance needs an authorized private Gateway and an approved provider route. |
| B | Provider registry, capability discovery, secure configuration and Creator administration | PARTIALLY IMPLEMENTED | Managed mode reads OpenClaw catalog metadata and a private operator policy. Creator can list, pause and resume eligible routes. Actual account eligibility remains pending. |
| B | Task-aware free-only routing, fallback, health monitoring, token and spending limits, usage accounting | PARTIALLY IMPLEMENTED | Managed text routing uses the same Creator agent. A local HTTP fixture exercised selection, safe fallback, health and budget accounting. Spending stays at zero. Live provider receipts and cap behavior are pending. |
| C | Browser microphone permission, microphone analysis, audio lifecycle, text fallback | VERIFIED LOCAL | Prior local browser checks inspected input levels and microphone track release. |
| C | Prerecorded playback and demonstration voice states | MOCKED | A real prerecorded asset and illustrative state controls simulate interaction. |
| C | Single Persian voice turn, speech-to-chat, local synthesis and cancellation | IMPLEMENTED — LIVE ACCEPTANCE PENDING | Browser and Gateway fixtures exercised the signed-in path, local-only requirements, disconnect propagation and text fallback. Actual Persian audio, live inference and native playback require an authorized staging device. |
| C | Controlled continuous Persian voice | LOCAL FIXTURE; LIVE PENDING | Opt-in foreground loop starts listening again after local playback ends; recognition stops at the final result. Per-listen silence timeout and session timeout bound microphone use. Independent VAD and background listening are not implemented. |
| D | Persistent Creator session context | PARTIALLY IMPLEMENTED | OpenClaw keeps its stable Creator session. The product stores completed text and voice turns per Creator and restores them after reload or sign-in. HTTP and Chromium fixtures passed. |
| D | Explicit personal notes, text search, edit, delete and export | VERIFIED LOCAL | Saved in the private product SQLite store by authenticated owner. The API fixture checked sign-out and sign-in persistence, persisted bytes on a separate database connection, and cross-account read or mutation denial. |
| D | Project notes and explicit retrieval into Creator text chat | VERIFIED LOCAL | The HTTP Gateway fixture checked personal and project note selection, exact owner/project/revision boundaries and separate sessions for selected-note turns. Live inference remains pending. |
| D | Consent-based relevance retrieval, preferences and persistent knowledge | VERIFIED LOCAL | Creator previews up to three relevant eligible notes and optional prior questions from the same owned scope. Exact revisions are checked before dispatch. SQLite backup and restore are available through the offline release tooling. |
| E | Browser camera, selected-frame screen capture and screenshot upload | VERIFIED LOCAL | Authenticated browser fixture tested permission denial, facing switch, preview, capture, screen shutdown, upload fallback, route navigation and mobile RTL. Real device acceptance is pending. |
| E | Selected visual context and Persian voice questions | LOCAL FIXTURE; LIVE PENDING | Shared vision endpoint accepts an explicit frame or bounded follow-up. Continuous voice alternates local recognition and synthesis; it never uploads a live feed. |
| E | Private TXT, Markdown and CSV storage, plain-text preview, download and deletion | VERIFIED LOCAL | The signed-in product API fixture checked exact downloaded bytes, UTF-8 and filename validation, size enforcement, CSRF and cross-account denial. |
| E | Restricted OpenResponses vision adapter | LOCAL FIXTURE; LIVE DISABLED BY DEFAULT | Separate port and credential, reviewed config pin, deny-all policy admission, PNG normalization, authorized model selection, usage and session isolation. |
| E | Private PDF, Office, CSV, text and image processing and downloadable reports | VERIFIED LOCAL | Real library parsing and generated PDF/DOCX/XLSX/PPTX files passed reader checks with synthetic inputs. OCR, model-based reasoning and visual search remain pending. |
| F | Printable draft documents and personal-note spreadsheets | VERIFIED LOCAL | Standalone HTML and UTF-8 CSV generated in the browser from explicit workspace data. Output escaping and CSV protection passed the local artifact test. |
| F | Provider-backed image, video, audio, music, presentations and document generation | MISSING | Product capability catalog and generation adapters are absent. |
| G | Existing private OpenClaw tool and paired-device access | PARTIALLY IMPLEMENTED | The upstream operator path is separate. There is no product permission layer for application launching, files, browser actions, commands, desktop companion, mobile actions or external tools. |
| G | Account-scoped project creation and listing | VERIFIED LOCAL | Workspace registers one explicit local action. Isolation, limits, CSRF and idempotent creation passed the HTTP fixture. |
| G–I | Private project tasks | VERIFIED LOCAL | The API fixture checked explicit creation, completion and reopening, with project and account isolation. |
| G–I | Device inventory | VERIFIED LOCAL · PAIRED RUNTIME DEFERRED | Read-only OpenClaw list and detail adapter, exclusive per-account assignment, separate consent, expiry and in-flight revocation. Device actions and Windows pairing remain open. |
| H | Local Workspace connector grants | VERIFIED LOCAL | One read-only account-scoped connector has a 15-minute grant, explicit revocation, and usage count. The fixture checked denial of unapproved scopes and connectors. |
| H | Email, calendar, web search, GitHub, cloud storage, messaging, APIs and MCP integrations | DISABLED | Catalog entries are unavailable. Official provider authorization, external adapters and credentials are pending. |
| I | Private task reminders | VERIFIED LOCAL | One cancellable deadline per task with persistent acknowledgement. A repeated acknowledgement preserves its timestamp; rescheduling resets it. The local API fixture verified account isolation and stale-deadline rejection. |
| I | Scheduled summaries, task follow-ups and in-app notifications | VERIFIED LOCAL | Persistent timer and startup recovery, account pause, cancellation, private inbox and idempotent acknowledgement. External delivery and workflows remain unavailable. |
| J | Creator role, read-only directory and operator registration codes and revocation | PARTIALLY IMPLEMENTED | Creator and member roles are present. The configured Creator can also revoke active member sessions from the browser and see a bounded local audit. The HTTP and Chromium tests verified enforcement. |
| J | Administrator role, suspension, provider and permission management, usage, spend, audit, security monitoring and emergency controls | PARTIALLY IMPLEMENTED | Member session revocation and its audit are implemented. Account suspension, expanded roles and emergency controls remain pending. |
| K | Free, Pro and Ultra monthly and annual lifecycle | VERIFIED LOCAL | An isolated customer sees the effective tier, term and expiration in Plans. Checkout remains disabled. |
| K | Registration-code activation and Creator credential separation | PARTIALLY IMPLEMENTED | Activation is enforced. The Creator bridge denies member accounts. Dedicated customer processes, databases and Unix listeners are verified with local fixtures. Operating-system and proxy isolation await live acceptance. |
| K | Entitlements, model restrictions, limits, lifecycle, isolated tenants and payments | PARTIALLY IMPLEMENTED | Local quotas, workflow eligibility and subscription lifecycle are enforced on customer runtimes. Models, payments and provider-backed features remain disabled. |
| L | Reliability and readiness | PARTIALLY IMPLEMENTED | Existing startup validation and local regression coverage. Offline artifact verification and database-only backup and restore are verified locally. Operational staging, shutdown and full recovery acceptance are pending. |
| Cross-cutting | Persian-first, RTL, headings, branding and accessible mobile interaction | PARTIALLY IMPLEMENTED | Persian Gate and direction handling are implemented. Authenticated Chromium verified a single composer row and no horizontal overflow at 320, 360, 390 and 393 CSS pixels in Persian and English. The 320-pixel file preview and Workspace controls were exercised. |

No production deployment, database migration, credential grant, or paid-provider activation is part of this milestone.


## Phase A checkpoint

The application and operator command share the existing server-side token-file validation and direct loopback transport. The browser uses the SHADVERSE session and receives no Gateway credential. The same Creator conversation key reaches the Gateway after sign-out and sign-in. No new data retention, browser permission, dependencies, or authentication rules were added.

**Evidence.** The targeted product auth and assistant suites passed eight tests on Node 24. The assistant proof uses a local HTTP fixture with synthetic Persian turns. It proves invariant routing across two SHADVERSE sessions, anonymous denial, authenticated schema rejection, and token-safe error reporting. Earlier live acceptance is historical evidence only.

**Resources.** No model calls or fees. The preflight sends at most two small requests to IPv4 loopback, with a five-second timeout per request. It does not open the SHADVERSE database.

**Continuation.** Use the reviewed commit in the [private staging procedure](deploy/shadverse/product/PHASE_04_STAGING.md), with the existing approved Creator-only Gateway configuration and a separately confirmed no-cost model route. Run `node manage.mjs check-gateway` on that host and require `ready_for_live_review`. Sign in through staging HTTPS using the Persian Gate, send a synthetic Persian message with a unique short marker, sign out and back in, then ask for the marker in Persian. Verify the live replies and continuity, denied member access, and absence of Gateway credentials in browser traffic. Record the reviewed commit and redacted acceptance evidence here. Phase B local work can proceed while live acceptance is pending.


## Phase B checkpoint

Managed orchestration is opt-in through an owner-only operator policy. No provider was enabled in this environment. The existing Creator Gateway remains the only inference transport. Commercial users cannot access its routes or credentials. A targeted HTTP fixture exercised Persian task selection, rejection of browser-supplied overrides, one pre-admission fallback, Creator-only pause and resume, token accounting, and a refusal after the unmeasured reservation exhausted the budget. The fixture did not call a real provider.

See the [model policy](deploy/shadverse/product/MODEL_POLICY.md) and [live acceptance queue](LIVE_ACCEPTANCE_QUEUE.md). Next independent milestone: the Persian speech path with an authorized local engine and text fallback.


## Phase C checkpoint

In the authenticated Creator Voice screen, the microphone control runs one Persian turn. Recognition requires the browser to report an available local `fa-IR` pack, and playback uses a Persian voice marked local. The transcript goes through the existing authenticated chat route. Replies also appear in Text Chat. Cancel, navigation and page hiding terminate the current browser work. The product closes the active Gateway connection if the browser disconnects. Live provider abort behavior remains a separate check.

**Local proof.** The targeted Chromium test used injected speech fixtures and a local HTTP Gateway fixture. It checked that recognition and playback remain local, the synthetic Persian transcript traverses the authenticated production route, unavailable recognition sends no inference request, and cancel closes the active Gateway connection. No provider was contacted and no actual Persian audio was recognized.

**Next independent milestone.** Persist explicitly saved personal memory notes under the authenticated account, with local ownership tests.


## Phase D checkpoint

Signed-in users can save, search, edit, delete and export their own explicit notes from Workspace → Memory with no project selected. Notes stay in the owner-only SHADVERSE SQLite state directory across sign-out. At this checkpoint, project notes kept their earlier local behavior. The API scopes list, update, delete and export to the authenticated account, including when the caller is the Creator, and requires CSRF on writes. Each account has a 100-note cap. Only the explicit Add action saves a note. This checkpoint kept notes local. The later memory retrieval checkpoint adds explicit opt-in.

**Next independent milestone.** Add explicit local document upload and download with ownership and quota enforcement before connecting any document to the Gateway.


## Phase E checkpoint

Signed-in Workspace → Files supports explicit UTF-8 text upload, literal preview, download and confirmed delete. Account identity scopes all file operations. The store enforces 1 MiB per file, 50 files and 10 MiB per account. Files are stored as bytes with generated IDs and are never executed or dispatched to inference. The targeted HTTP test passed, including denial of invalid filenames, invalid UTF-8, oversized files and cross-account access. Production proxy and protected storage remain part of private staging acceptance.

**Next independent milestone.** Add local downloadable creation using explicit draft content, without enabling external generation.


## Phase F checkpoint

Workspace → Conversations exports the selected saved draft as standalone printable HTML with Persian RTL support. Workspace → Memory exports the account’s explicit notes as UTF-8 CSV. The targeted artifact test checked Persian text, HTML escaping, script blocking and spreadsheet formula neutralization. Both exports run in the browser.

**Next independent milestone.** Start Phase G with an account-scoped project action and use the existing workspace.


## Phase G checkpoint

Workspace → Projects uses the authenticated action registry to create and list private projects. The single allowlisted action validates a name, derives the owner from the session and records successful creation with a generated ID and timestamp. The HTTP fixture checked anonymous denial, CSRF, unknown actions, requester-supplied owners, cross-account isolation, persistency across sign-out and the 50-project limit. Repeat submissions of an existing name return its existing record. The registry has no shell, device, external messaging, background jobs or model-triggered execution.

The follow-up checkpoint adds Workspace → Projects → Tasks. It supports creating, listing, completing and reopening tasks and caps storage at 100 tasks per project. The targeted HTTP fixture verified the Persian title, exact project and account scope, persisted completion, repeat completion and reopening. Browser controls are pending staging acceptance. Deletion, scheduling, and model-triggered actions remain outside this checkpoint.

**Next implementation step.** Start Phase H with the disconnected integration catalog and an authenticated account-owned grant lifecycle. Verify consent scope, expiry and revocation using a local fixture. Keep real outbound connectors disabled until official authorization is available.


## Phase H checkpoint

Monitor & Tools exposes a SHADVERSE Workspace connector that reads only the signed-in account’s project count. A 15-minute grant requires explicit consent. Revocation is immediate on the server. The API returns credential-free metadata, last use and a cumulative count, and leaves every external connector unavailable. One synthetic HTTP test checked expiry, revocation, ownership, CSRF, narrow scope, absence of a synthetic external connection and correct read accounting. Browser controls await private staging acceptance.

**Next independent milestone.** In Phase I, add an account-scoped reminder for an existing project task. Store its due time, expose explicit create and cancel controls, and surface due reminders on the authenticated Workspace page. Verify ownership, deterministic clock behavior and cancellation locally before adding any worker or outbound notification.


## Phase I checkpoint

Authenticated users can set or cancel one reminder for a task in their own project. The server accepts a future timestamp within 366 days and persists it as an epoch in milliseconds. A due reminder appears in Projects when the view loads or task data refreshes. A completed task suppresses its reminder. Reopening restores the reminder unless it was canceled. No worker, external notification, provider call or unattended action runs. The isolated HTTP fixture covered separate accounts, a future timestamp, a deterministic overdue record, completed-task suppression, and cancellation. Browser date entry and acknowledgement passed a local Chromium fixture. Private staging acceptance remains pending.

Acknowledgement is scoped to the owner, project, task, and displayed deadline. It survives a fresh login and rescheduling clears it. The targeted HTTP fixture used private SQLite and synthetic accounts, including a direct persisted-state check.

**Next checkpoint.** Connect explicit Creator memory selection and product conversation history.


## Conversation history checkpoint

Product history records completed text and voice turns after successful Gateway replies. The authenticated Creator sees their own history, 25 turns at a time. A different Creator sees their own empty history and member access is denied. Failed and canceled fixture turns were excluded. Existing Gateway-only transcripts are not imported. Browser reload restoration was verified with a local Chromium fixture.


## Scoped memory retrieval checkpoint

Workspace → Memory supports personal notes and notes linked to a persisted private project. Selecting a note shows its text in the Creator composer. Sending explicitly shares one exact saved revision with the configured model, through an isolated Gateway session for that turn. Ordinary turns keep the normal stable session. The server enforces account, project and revision and rejects stale, foreign and wrongly scoped references before dispatch. Request context is included in managed route sizing. Product history stores the visible message and reply without adding the note text to its stored request. A reply may contain material from the shared note, and OpenClaw may retain the separate turn under its own storage policy.


## Workspace integration and narrow-mobile checkpoint

The authenticated Chromium flow connects project creation, task creation, reminder scheduling and acknowledgement, scoped memory selection, a fixture-backed Creator response, reload restoration, file upload and literal preview. It then signs in as a second user and checks project and file separation. The composer retains all four controls in one row at the tested narrow widths. Workspace rows wrap without losing hit targets and file preview stays within its column. No renderer, brand styles or media changed. All Gateway and speech fixture results are local evidence.


## P0 multimodal checkpoint

JARVIS Vision uses browser camera and screen permission requests and the local file picker. It previews one normalized frame, supports rotation and retake, and sends only on explicit authorization. Screen capture stops after the selected screenshot. Creator text questions and foreground Persian voice share the restricted OpenResponses route. Ordinary text and voice retain the existing conversation history path.

Local validation passed 15 product tests, including synthetic media and speech in Chromium, real authenticated product endpoints, and a loopback OpenResponses fixture. An additional offline check exercised the pinned OpenClaw deny-all matcher against shell, browser, messaging, node, scheduling and extension tool names. The checks do not establish the effective tool policy of a deployed Gateway or actual provider vision quality.

**Continuation.** With authorized private staging, complete the [P0 vision staging procedure](deploy/shadverse/product/VISION_STAGING.md). Verify the separate runtime's effective tool policy, the exact zero-cost model, and one Persian turn plus follow-up with a synthetic camera frame or screenshot. Check physical camera and microphone release on supported devices. Until then, leave admission unset.


## P0 live integration handoff

The accessible Cloud workspace gives no authorized SHADVERSE staging destination or outbound identity. No private proxy configuration, provider account, or physical device was available to inspect. The existing preflight exited `not_configured` locally. No live request or provider inference was made.

The corrected Phase A archive built and started locally from the reviewed Git tree. The loopback product process rejected unauthenticated session access and served no Gateway endpoint. The new two-Gateway preflight stops if Creator ingress fails, validates the pinned vision admission, and issues only empty loopback requests. An HTTP fixture verified ordering and redaction. Explicit vision Stop now closes the in-flight upstream connection and settles the connected caller with HTTP 409. Client disconnect behavior and reserved usage were also verified locally.

The daily ledger still reserves the catalog context window plus the maximum output before dispatch. It settles on valid measured receipts and retains the reserve when accounting is absent, including cancellation. Text and vision share a UTC-day ledger. A lower input cap has no verified provider-side enforcement across visual turns, image reuse, or automatic runtime activity. Keep the conservative reserve pending measured and enforceable limits.

**Continuation.** Obtain authorized private staging access. Inspect the effective proxy and both runtime configurations read-only. Run the existing Creator preflight before the new separate vision preflight. Keep inference disabled until the exact provider and effective runtime policy are verified. Then run the two-turn synthetic test and collect the redacted usage delta and physical-device evidence.


## Intelligent memory checkpoint

Personal and project memory now support ordinary notes, preferences, persistent knowledge and a per-note permission to appear in ranked results. Newly saved and existing notes are private by default. The Creator explicitly requests a local preview for the current question and scope. The UI displays the exact candidate text before Send. Older questions are searched only when selected, and remain restricted to the matching project or personal scope. Changed approvals, stale note revisions, foreign projects and mismatched references fail before dispatch.

The product reuses its private OpenClaw OpenResponses bridge for approved context, in a separate session. Its account-scoped SQLite notes do not migrate into the upstream workspace-wide memory index. Persian/Arabic character normalization supports relevance and duplicate detection without embeddings. Application and HTTP Gateway fixture tests covered access, stale approval, duplicate variants, private defaults and exact dispatch.

**Continuation.** Implement bounded document extraction and genuine artifact generation without routing files to the privileged Creator agent. Private staging and live providers are deferred by Creator decision.


## Document intelligence checkpoint

Workspace files can perform bounded local passage search, extractive summary, two-source comparison and spreadsheet statistics. A private optional worker parses PDF, DOCX, XLSX, PPTX and supported images and generates actual downloadable PDF, Word, Excel and PowerPoint reports with Persian RTL settings. Stored images can be queued to the existing Creator Vision preview by explicit action. No documents, prompts or provider calls leave the product during local analysis. Independent readers opened outputs in the authenticated integration test.

## Restricted research checkpoint

The Creator Research view can retrieve bounded structured citations and read listed pages through the documented OpenClaw tools endpoint. Use of the actual provider is disabled by default and deferred. The local HTTP fixture checked fixed tools, scope, structured source responses, provider mismatch, pinned-config invalidation, and no forwarded credentials in browser data. No external sources, prices or provider approval were fabricated.

## Reviewed action checkpoint

Authenticated users can ask the composer to review a bounded Persian or English request to create a project, add a task to an owned project, or open an HTTPS site in their browser. The server returns a preview and scopes write approval to the session and a two-minute lifetime. A confirmation is single-use. Project ownership and quotas are enforced by the existing action registry at execution. Direct shell, privileged tools and device routing remain disabled. The HTTP integration test covered no write before approval, replay, cancellation, unauthorized project and cross-session denial.

## Local workflow checkpoint

Workspace → Projects can schedule an owned project's task summary once, or every 24 hours from the selected start time. The in-process scheduler checks at startup and periodically. Read and publication share a SQLite transaction. Overdue recurring schedules catch up once after a restart and resume their original cadence. The account can pause pending work, cancel a schedule, or clear completed history. Each job retains its latest local result. Optional summary notices and explicit task follow-ups enter an account-scoped inbox. Completing a task suppresses its next reminder and closes the job. Publication is unique per scheduled run; repeat acknowledgements preserve the original timestamp. Keep the latest 100 notices per account, with explicit clearing of acknowledged items. Restart tests verified account isolation, pause and resume, cancellation, suppression and duplicate-free publication. No external action, inference or notification delivery is scheduled.

**Continuation.** Device inventory is implemented. The private Creator Bootstrap realm is implemented. Paired runtime and tool invocation remain deferred. Creative media providers, external connectors, skills activation, full administration and commercial isolation remain open. Staging, physical devices and provider acceptance remain deferred.


## Read-only device inventory checkpoint

Monitor & tools projects status from the dedicated OpenClaw inventory profile only after the configured Creator offers an exclusive per-device grant and the target account accepts it. Local fixtures verified exact CLI calls, absence of inherited credentials, isolation, expiry and revocation during a pending read. Windows and physical pairing remain deferred.


## Creator Bootstrap checkpoint

The private Creator realm supports a versioned schema and authenticated import/export with revision conflict checks. It starts empty. Project relationships map organizational records to owned Workspace projects. Ranked Composer previews can opt into scoped records and reject stale revisions. Fixed identity instructions mark the authenticated Creator as the authorized primary user without inventing personal facts. Synthetic HTTP integration covered account isolation, project mapping, secret rejection, export, preview-only behavior and exact dispatch.

## Streaming text checkpoint

The Creator composer now displays authenticated OpenResponses SSE deltas as they arrive and persists the validated final turn only. Local HTTP and browser fixtures verified first text preceding completion, disconnect propagation, credential fragments crossing events, and no retention of canceled or failed turns. Time to first useful text and completion are measured. [RC latency targets](deploy/shadverse/product/CONVERSATION_LATENCY.md) describe first audio, speech completion and interruption measurements. Physical Persian and provider acceptance remain deferred.

**Continuation.** Add audited FREE FIRST, BALANCED, QUALITY and manual selection to the existing zero-spend Creator model router. Customer credential and tenant-runtime activation remain disabled.


## Creator model selection checkpoint

The Creator composer supports FREE FIRST, BALANCED, QUALITY and manual selection through the existing policy. The audit records route, strategy, task and outcome. Local fixtures verified ranking, manual selection, refusal of unapproved routes, budget reservation and measured accounting.

## Offline release readiness checkpoint

The operator CLI verifies a detached Ed25519 signature, archive digest and length, release channel, forward version and installed schema compatibility. It snapshots the SQLite database, checks integrity, and restores to a fresh private directory while invalidating sessions and activation codes in the copy. Synthetic tests exercised tampering, rollback rejection, live-mode SQLite reads and restore isolation. Upload recovery, migration, release activation and rollback drills remain pending. [Operator procedure](deploy/shadverse/product/RELEASE_CENTER.md)

## Creator session administration checkpoint

The configured Creator can revoke all active sessions for an individual member from the existing administration panel. The same transaction writes a bounded audit without credential material. The interface displays the ten most recent events. The local HTTP and Chromium tests exercised Creator and account boundaries, CSRF, repeated revocation and denial on the next request.

**Continuation.** Define the customer runtime admission boundary and route tenant operations through an explicitly isolated runtime and state mapping. Verify two synthetic accounts cannot cross state, credentials or action permissions before adding server-side Free, Pro and Ultra entitlements. Customer inference stays disabled. Scoped device-action preparation, external connectors, creative generation, skills activation and consolidated release packaging remain open.


## A–Z package 01 · Customer runtime

Verified locally with two synthetic customers and a separate Creator process. Customer mode binds a fresh database to one member and HTTPS hostname. It uses its own Unix listener and an explicit local API allowlist. Runtime startup does not load Creator credentials or initialize Gateway-backed features. The fixture exercised isolated cookies, project and memory scope, document payloads, workflow IDs, conversation history, provider denial and tenant-bound SQLite restore. Separate service identities, TLS routing, custody and live provider admission remain pending. [Operating procedure](deploy/shadverse/product/CUSTOMER_RUNTIME.md)

**Continuation.** Add server-enforced commercial tiers and lifecycle to the customer runtime. Preserve Creator access and keep customer inference disabled.


## A–Z package 02 · Local commercial entitlements

Free, Pro and Ultra enforce project, personal note and document limits. Scheduled workflows require active Pro or Ultra. Offline operator overrides set monthly or annual terms and support suspension, restoration, terminal revocation and a bounded audit. Expiration blocks sessions, enrollment and scheduling. Two-customer HTTP fixtures verified quota exhaustion, downgrade, expiry, stale cookie denial, audit and tier isolation. Meeting eligibility is recorded while the runtime is unavailable. Creator-side centralized management, billing and provider-backed allowances remain pending. [Plan and operator policy](deploy/shadverse/product/CUSTOMER_RUNTIME.md)

**Continuation.** Add a public module preview and contextual Persian Gate. Keep guest inference disabled.


## A–Z package 03 · Smart entry

Guest-first Persian and English module navigation uses static descriptions. The same Gate supports contextual sign-in and registration, direct entry at `/login`, secure session restoration and explicit sign-out. Chromium verified opening the preview without a session, Escape and focus return, one-time code enrollment, return to Projects, role-based controls and continued Creator login. Direct anonymous API access to workspace and chat was denied. Guest trial and unimplemented Meetings and Studio operations remain unavailable.

**Continuation.** Implement the Connect Hub's narrow adapter lifecycle and a reviewed read-only OpenClaw skill discovery path. Keep external provider authorization and skill execution deferred.


## A–Z package 04 · Read-only skill inventory

The configured Creator can inspect readiness, disabled/restricted state, platform compatibility and available installed versions through a dedicated OpenClaw inventory Gateway. The product projects a narrow vocabulary and sends no paths, descriptions or install commands to the browser. The fixed RPC, role checks, rejection of caller-selected agent parameters, separation from device inventory, and a closed response after profile misconfiguration were verified by a local CLI fixture. External connector adapters and controlled skill activation remain open. [Operating procedure](deploy/shadverse/product/SKILL_INVENTORY.md)

**Continuation.** Implement the first narrow authorized connector adapter against a synthetic protocol server, with per-account consent expiry and revocation. Keep real authorization disabled. Review the skill activation boundary separately and require a pinned approved revision before any enable operation.


## A–Z package 04 · Reviewed MCP connection check

The designated Creator can explicitly admit a 15-minute connection check for one loopback MCP profile. The product reuses OpenClaw's fixed probe command and reports projected health. Consent expiry, revocation, account scope, closed behavior after an endpoint change and rejection of tool invocation passed the CLI fixture. Actual OpenClaw-to-MCP transport and external provider OAuth remain pending. [Connect Hub procedure](deploy/shadverse/product/CONNECT_HUB.md)

**Continuation.** Begin package 05 with offline reviewed device action preparation. Bind each preview to a specific accepted device grant, session and fixed supported capability. Verify cancellation, replay rejection and account isolation in the paired-runtime fixture before adding any dispatch. Continue external OAuth and skill activation separately after their approved runtime and permission contracts are defined.


## A–Z package 05 · Reviewed Windows notification

A distinct, opt-in action profile can dispatch one fixed passive Windows notification after an explicit expanded device grant and single-use session-bound preview approval. Focused tests proved changed permissions, cross-account and cross-session denial, stale sessions, unsupported commands, cancellation, timeout, revocation during dispatch and exact single OpenClaw CLI invocation. Windows pairing and actual delivery remain pending. [Procedure](deploy/shadverse/product/DEVICE_INVENTORY.md)

**Continuation.** Implement the Creative Studio job lifecycle with a real local document provider and honest provider-disabled states for image, audio, video and music. Require owner-only artifacts, validated output, quota and cancellation.


## A–Z package 06 · Creative Studio and local reports

A versioned Studio catalog and bounded, owner-only queue generate real local document reports with verified artifact downloads. Local tests verified quotas, cancel, retry, rejection of invalid output, actual DOCX bytes and cross-account denial. Image, audio, video and music remain explicitly provider-disabled. [Operator and product guide](deploy/shadverse/product/STUDIO.md)

**Continuation.** Implement the offline Meeting record and consent workflow with accurate manual transcript provenance, real minutes exports and explicit project task approval. Keep live transcription and audio participation disabled.


## A–Z package 07 · Private manual meetings

Four meeting mode labels share a working manual workflow with owned project association, explicit participant-consent attestation, pause/resume/stop, ordered transcript entries with uncertainty, private summaries and decisions, retention and one-time approved task creation. The tests opened real RTL DOCX minutes, rejected cross-account requests and verified a plan downgrade blocks further meeting access. JSON exports preserve manual provenance. Capture, transcription and live participation remain unavailable. [Meeting guide](deploy/shadverse/product/MEETINGS.md)

**Continuation.** Start package 08 by extending the existing Bootstrap with a reviewed activation policy for exact pinned organizational skill revisions. Keep remote skills and executable actions disabled during offline work.


## A–Z package 08 · Reviewed organizational knowledge skills

The existing Bootstrap now supports exact fingerprint approval and revocation for context-only skills. The fingerprint binds text and permission to the mapped project. The local HTTP integration verified inactive imports, denial for other creators and wrong pins, scoped retrieval through the genuine conversation entry point with a Gateway fixture, and invalidation on revoke, reapproval or replacement. Executable OpenClaw skills and remote installation remain unavailable. [Creator Bootstrap](deploy/shadverse/product/CREATOR_BOOTSTRAP.md)

**Continuation.** Instrument the supported local Persian voice pipeline and use the existing streaming text boundary for voice turns. Measure recognition completion, first useful model text, first playback signal and cancellation separately without recording speech in diagnostics.


## A–Z package 09 · Persian voice turn diagnostics

Voice turns use the existing text stream and request final transcription at the browser speech-end event. Monitor & tools distinguishes recognition, first useful model text, first playback event, local playback cancel call and turn time. Chromium verified the production browser path against synthetic local recognition, synthesis and Gateway fixtures, including stream and playback cancellation. Actual acoustics, multiturn latency and audio streaming are pending. [Latency procedure](deploy/shadverse/product/CONVERSATION_LATENCY.md)

**Continuation.** Add Creator Guardian's server-enforced emergency pause for private inference and reviewed device dispatch, with a bounded audit. Preserve default behavior until the Creator pauses a capability.


## A–Z package 10 · Guardian

Creator-only account suspension revokes member sessions and prevents new login. An emergency pause survives restarts, gates inference and reviewed device dispatch server-side, stops local in-flight requests, and invalidates pre-pause device approvals. Targeted security fixtures covered roles, CSRF, fresh login after restore, stream disconnect, no retry/persistence of the aborted turn, and device approval replay denial. Isolated tenant entitlements remain operator-managed. [Guardian](deploy/shadverse/product/GUARDIAN.md)

**Continuation.** Add signed offline staging of compatible SQLite copies and rollback from an untouched snapshot. Exercise uploaded document and Studio artifact custody in package 11.


## A–Z package 11 · Signed offline preparation and rollback

The update CLI verifies the signed candidate against the actual snapshot schema, prepares the bundled additive migration on a new copy and binds it to the signed module/version manifest and source commit. Offline integrity and foreign-key checks cover the prepared and rollback copies. Local tests verified tamper rejection, exact upload and Studio BLOB preservation, old-schema restore, intact source and cleared sessions on copies. No archive code is executed. [Release procedure](deploy/shadverse/product/RELEASE_CENTER.md)

**Continuation.** Run the consolidated, targeted package 12 scenarios. Track any gaps before visual approval and final release-candidate packaging.


## A–Z package 12 · Cross-module local acceptance

The targeted product regression pass covered guest activation and workspace return, Creator Bootstrap and streaming, two isolated commercial instances, immediate downgrade denial, single-use reviewed device dispatch via CLI fixture, manual meetings through real minutes and one approved task, Studio outputs through independent readers, connector and context-skill revocation, and signed snapshot migration and rollback. It included the existing mobile Workspace, voice and restricted vision fixtures. Product paths and bytes are real. The Gateway, paired-device CLI, browser speech and provider side effects are synthetic in this pass.

## A–Z packages 13–14 · Release preparation

The final visual package remains frozen while provider-backed creative generation, media capture/participation, executable skill lifecycle and external connector acceptance remain open. The reproducible product source snapshot and reviewed hosting templates are available for engineering use. Final candidate signing, visual approval, private-staging acceptance and deployment remain pending. [Offline preparation](deploy/shadverse/product/RELEASE_CANDIDATE.md)

**Continuation.** Extend package 07 with explicit browser capture consent and bounded local audio chunks. Test capture, pause, stop, permission denial and track teardown with synthetic devices. Keep automated transcription, participation and external inference disabled until separately approved.


## Meeting audio capture

Locally verified foreground-only WebM/Opus capture uses a separately consented, session-bound take and current meeting/entitlement checks on each chunk. It includes a bounded queue, lease, ordered storage, private WebM and manifest export, and cascade deletion. Chromium with a synthetic microphone verified real browser capture and acquisition/teardown behavior. Physical device acceptance and transcription remain pending. [Meeting guide](deploy/shadverse/product/MEETINGS.md)

**Continuation.** Add provider-neutral source-bound meeting processing requests and complete manual transcript provenance and output links. Keep automated processing disabled without an authorized provider.


## Meeting output and processing review

Verified locally through the authenticated product. Meeting search is owner scoped, decisions and summaries can cite exact transcript segments, DOCX includes source citations, and existing task reminders can be set after explicit approval. Approved linked summaries and decisions participate in project context review only while the meeting exists. A session-bound, expiring processing review validates exact source revisions, consent, mode and audience before returning an honest provider-disabled result. No automated output, media upload, or live participation is configured. [Meeting guide](deploy/shadverse/product/MEETINGS.md)

**Continuation.** Extend connector authorization using OpenClaw's existing isolated authentication capabilities without enabling an external provider. Keep executable skills and creative media providers gated on independently approved artifacts and runtime custody.


## Connector authorization hardening

The existing OpenClaw MCP connection check now pins the local executable and private profile along with the endpoint. Grant expiry, replacement or revocation aborts an ongoing check and prevents publication. Two local fixtures covered access and exact CLI isolation plus abort and stale-result rejection. External OAuth and tool invocation remain blocked without an approved connector and reviewed credential owner. Executable skills and media generation likewise remain gated on approved artifacts/providers and an isolated runtime.

**Continuation.** Verify custody and rollback of retained audio alongside existing Studio and Workspace artifacts. Keep external adapters and final release signing disabled.


## Recording admission, custody and recovery

Creator Guardian can pause recording and permanently interrupt already issued permits on that instance. Pro and Ultra enforce different account storage limits, in addition to per-take limits. Offline backup and restore preserve exact ordered audio bytes and invalidate active capture bindings and sessions in the restored copy. The source remains untouched. The local fixtures cover pause/resume admission, plan and scope boundaries, exact restored bytes, and unchanged document and Studio recovery.

**Continuation.** Run targeted cross-module verification and record the outstanding visual, physical-device, provider, isolation and operator acceptance gates. Prepare the unsigned offline engineering snapshot only.

## Meeting and recovery engineering snapshot

The targeted cross-module pass completed 21 tests, with no failures or skips. It covers authenticated product paths, synthetic microphone capture in Chromium, ordered WebM storage, reviewed meeting sources and task reminders, connector cancellation and offline recovery. The teardown path was rechecked after ensuring an unexpected recorder-stop error still releases its tracks. The unsigned source snapshot remains engineering-only.

**Next implementation checkpoint.** Add an isolated media decoder and segment validation at the meeting processing boundary. Prove its resource limits and interval integrity using synthetic audio. Add a transcription or diarization adapter only after an exact provider/runtime and its data policy are approved. Actual desktop/mobile device and output acceptance, executable skill custody, external OAuth, creative media, visual approval and final release stay open.

## Audio hardening milestone 1

The opt-in Linux worker uses a bounded WebM parser and maintained libopus decoding after a deny-by-default seccomp probe. Original evidence is retained unchanged. Browser and HTTP fixtures exercised actual synthetic Chromium WebM, limits, malformed and reordered packets, truncated-prefix classification and canceled/withdrawn work. External adapters remain disabled.

## Audio hardening milestone 2

Audio processing requires an exact stopped take that passes the sandbox and binds its original hash and duration. The provider-neutral meeting contract verifies source citations, audience, Persian timing and anonymous speaker uncertainty. Targeted tests covered valid and invalid Chromium media, blocked providers, output constraints and existing protected meeting flows. External processing remains disabled.

## Audio hardening milestone 3

Studio jobs pin their local adapter and verify retained artifact digests on download. Guardian can abort active work and cancel queued work. Executable skill review validates exact eligible OpenClaw inventory pins and narrow permissions, with revocation and a Guardian stop. Local tests verified exact pins, wrong version and permission denial, revoked review, Studio pause, SHA-256 and real DOCX output. Skill execution and external media generation remain disabled.

## Audio hardening milestone 4

Recovery tests preserve accepted audio and earlier generated artifacts while clearing sessions, active capture permits, outstanding Studio jobs and executable skill reviews in restored copies. The live source remains unchanged. Deleted, expired and consent-withdrawn meeting inputs are rejected, including approvals created before withdrawal. Local fixtures also verify stale sessions, canceled validation and no tenant access to Creator credentials, Bootstrap or out-of-plan media.

## Audio hardening milestone 5

The focused cross-module run passed all 27 tests. It covered real Chromium WebM from synthetic input, independent document reading, Studio digest and pause, OpenClaw inventory and connector fixtures, tenant and Creator scopes, consent and emergency-stop behavior, and offline recovery. The unsigned engineering snapshot remains distinct from final release, provider and physical-device approval.

**Next implementation checkpoint.** Accept the isolated worker on the approved physical desktop and mobile matrix. Then select an explicitly authorized zero-cost Persian provider and implement the first scoped transcription adapter using the validated-source contract. Executable skills, creative adapters and final signing remain separately gated.

## Audio hardening milestone 6

The visual handoff records the premium SHADVERSE direction, guest-first navigation, contextual authentication, mobile Persian Gate, accessible intro, Creator workspace, voice, vision and four meeting modes. Visual production and approval remain pending. [Visual handoff](deploy/shadverse/product/VISUAL_HANDOFF.md)


## GC-01 · Guide Center and live readiness

| Surface | Status | Scope |
| --- | --- | --- |
| Guest and signed-in Guide | IMPLEMENTED | Persian-first bilingual catalog, interactive tutorials, command search, contextual Persian Gate, FAQ, troubleshooting and What’s New. Plan limits come from the entitlement registry. |
| Live status, Skill inventory and Update Center | IMPLEMENTED | Same-origin status projection from feature gates, Creator-only skill version inventory, build commit and prepared release metadata. Status changes follow the running process and are checked on entry and refresh. |
| Ask JARVIS | IMPLEMENTED; LIVE PENDING | Eligible Persian Creator path prepares a draft for user review. No request is sent from the Guide. |
| Private staging package | PREPARED FOR OPERATOR REVIEW | Deterministic exact-commit source packaging and a separate service, Gateway admission, acceptance and recovery runbook. No deployment or infrastructure change. |
| Persian inference, native voice and automatic meeting processing | LIVE PENDING / PROVIDER BLOCKED | Run the ordered synthetic test matrix after approval. Meeting transcription and diarization still need separately approved adapters. |

[Guide Center](deploy/shadverse/product/GUIDE_CENTER.md) · [Persian readiness](deploy/shadverse/product/PERSIAN_READINESS.md) · [Private staging](deploy/shadverse/product/PRIVATE_STAGING.md)

Targeted verification passed 20 of 20 tests on Node 24 and local Chromium. The cases cover 320 px Guide discovery in Persian and English, onboarding persistence, contextual sign-in and focus return, no-spend Ask draft behavior, tenant plan visibility, skill endpoint access, Guardian, Persian voice via fixtures, meeting adapter contracts, workspace integration and SQLite release recovery. Live Gateway, model and physical device evidence remains pending.

## Functional recovery

The Creator reported opening the GC-01 baseline on real Windows. Functional and visual acceptance were rejected. The mobile acceptance path is blocked by the existing IP restrictions. The release update awaits a separate staging decision.

| Capability | Status | Evidence or remaining dependency |
| --- | --- | --- |
| Secure Remember Me and account recovery | IMPLEMENTED | Browser opt-in, owner-verified operator recovery, digest-only code storage, expiry, replay rejection and all-session revocation. |
| Creator administration | IMPLEMENTED | Bounded registration issuance/revocation and audit, product health, model usage counters and emergency pause of Guardian scopes. Separate account and tenant boundaries remain enforced. |
| Vision preview | IMPLEMENTED | First-frame capture gating, permission/API feedback and upload fallback. Creator's exact Windows fault and live vision approval remain pending. |
| Private research history | IMPLEMENTED | Owner-scoped recent queries and sanitized citation data in SQLite, with expiration and explicit clear. The restricted live research provider is still blocked. |
| Workspace, subscriptions and meetings | LOCALLY VERIFIED | Existing isolated product and browser workflows cover persistence, tenant limits, manual meetings, recordings, audio validation, documents and Studio exports. The native-device pass is pending. |
| Live text and voice | BLOCKED | Official account route, quota, data and cost authorization, Gateway scope and physical Persian browser support still require evidence. |
| Customer provider login, automatic meeting ASR/diarization and external Studio generation | NOT IMPLEMENTED | No approved provider/adapter; retain existing local workflows. |
| Universal internet access | BLOCKED FOR LIVE ACCEPTANCE | HTTPS app/session readiness is local. Keep the staging network perimeter until real security acceptance and Creator deployment approval. |

[Functional recovery](deploy/shadverse/product/FUNCTIONAL_RECOVERY.md) · [Visual recovery backlog](VISUAL_RECOVERY_BACKLOG.md)

The targeted Node and Chromium regression passed 26 of 26 tests. The suite exercised the existing Persian Gate and Guide, remembered sessions and verified recovery, registration and Guardian authorization, isolated customers, workspace reload after service restart, private research history, vision capture, voice fixtures, Studio and recording boundaries, and SQLite preparation/rollback. Vision and voice provider responses in local tests came from fixtures. No live inference, staging update or physical-device acceptance occurred in this checkpoint.

## F01 Intelligence Core

Development baseline `0f22bdf5ca1ce6fda27652477e57ee8ef22f1de4`. The existing private staging deployment was left untouched.

| Capability | State | Evidence or gate |
| --- | --- | --- |
| Provider admission and controls | LOCALLY VERIFIED | Expired, missing-review, paid and unknown-cost routes fail closed. Provider/model pause, safe fallback, measured and reserved local accounting and no-inference Gateway diagnostics are covered. |
| Conversation and memory | LOCALLY VERIFIED | Owned personal/project threads, literal search, rename, delete, preserved earlier history and isolated continuity keys. Streaming, cancellation, explicit retry, scoped approved context and private JSON import use existing product paths. |
| Customer-owned provider architecture and tier enforcement | LOCALLY VERIFIED | Tenant-only Unix socket with an owner-scoped credential and reviewed per-route plan allowlist. Local fixture coverage confirms binding, quota and downgrade behavior. The approved runtime and provider account remain pending. |
| Official provider permissions and real bilingual inference | BLOCKED | Requires a verified authorized runtime and exact account/model, terms, region, quota, charge, tool and fallback review. No live inference or provider enablement in F01. |
| Development sequence | IMPLEMENTED | Readiness tracker separates local development and accepted operational evidence. F02 is the next phase after a separate instruction. No deployment approval inferred. |

[Readiness tracker](PRODUCT_READINESS.md) · [F01 activation procedure](deploy/shadverse/product/INTELLIGENCE_CORE.md)

The F01 targeted Node/Chromium regression passed 20 of 20 tests. The assistant and narrow-browser cases were rerun successfully after the final privacy change to search. Provider responses and protected Unix-socket routing were tested with local fixtures. The managed runtime and customer account were not live verified.


## F02 Voice, Vision and Devices

Development only from `1a4be44a6bf957d1ff22a9f90e662db48dcaffbd`.

| Capability | State | Evidence or remaining gate |
| --- | --- | --- |
| Foreground Persian voice | LOCALLY VERIFIED | On-device-only speech admission, permission/no-device errors, streamed F01 text before playback, reviewed dictation with no implicit send, explicit retry, cancellation and completed-history checks. Chromium uses speech and inference fixtures. |
| Camera and screen | LOCALLY VERIFIED | Synthetic Chromium streams verify camera denial, first-frame gate, facing changes, stop on navigation, screen fallback and upload dimension rejection. The reported Windows failure is unresolved. |
| Isolated image understanding | LOCALLY VERIFIED | Loopback fixture validates restricted dispatch, streamed credential filtering, session/frame/thread association, cancellation and only completed text saved on explicit request. Real multimodal provider remains blocked. |
| Device consent and cancellation | LOCALLY VERIFIED | Approval, grant expiry/revocation, session checks, local cancellation and Guardian coverage use fixture inventory and action profiles. Windows delivery and physical pairing remain blocked. |
| F02 readiness | 6/15 development, 0/15 live | Existing local points retained. Physical device and real provider acceptance criteria remain open. No deployment or F03 activation. |

[Operator and physical acceptance procedure](deploy/shadverse/product/VOICE_VISION_DEVICES.md)

The F02 targeted regression passed 8 of 8 tests. The Vision/device cancellation pair and the foreground voice/workspace pair passed after their final boundary changes. The runtime tests used synthetic media, local OpenClaw/Gateway and speech fixtures, and isolated state.

## F03 Research and Creative Studio

Development from `b98e3104309afabcadf32671f439ecb7ac9612de`.

| Capability | State | Evidence or remaining gate |
| --- | --- | --- |
| Restricted research | LOCALLY VERIFIED | Persian/English fixture queries, exact cited URLs, guarded read admission, redirect rejection, timeout/cancel, quota, owned project history and explicit deletion. Chromium exercises the real product UI against a local Gateway fixture. |
| Studio | LOCALLY VERIFIED | Real local reports with existing worker, owner-only attachment, quota, repeat-safe submit/retry, cancellation, source removal and Guardian. Only local report generation is wired in the product. |
| Media adapter architecture | IMPLEMENTED | Fixed reviewed provider, model and formats; rejects unknown cost and unverified license. Synthetic bytes verify validation and queue transitions. No external generation or approved provider evidence. |
| Live providers | BLOCKED | Exact eligible accounts or weights, commercial rights, retention and venue, quota, zero marginal cost, dedicated runtime, tested cancellation and actual artifacts remain pending. |
| Readiness | 5/10 F03 development, 48/100 overall development, 0/100 accepted live | No additional points for fixtures of future external capabilities. No deployment and no start of F04. |

[Research](deploy/shadverse/product/RESEARCH.md) · [Studio](deploy/shadverse/product/STUDIO.md) · [Provider candidates](deploy/shadverse/product/STUDIO_PROVIDERS.md)

F03 targeted regression passed 15 of 15 tests. The dedicated Research suite passed again after requiring direct non-cached citation reads. The report integration generates real DOCX and checks owner-bound downloads. External provider, timeout and media generation cases use deterministic local fixtures. The exact-commit source package includes the research and provider runbooks.


## F04 Workspace, Documents and Meetings

- Workspace supports project-scoped files, movement between that owner's personal and project collections, task title editing, and local search over authorized workspace records. Search opens relevant product surfaces. Existing reminders and conversation history persist in SQLite.
- Document comparison links to each owned source. Textless PDFs explicitly report unavailable OCR. The existing private document worker and Persian RTL report formats remain in use.
- Owners can correct manual transcript text and anonymous speaker labels while keeping timestamps and citations. Dependent entries require renewed source review before knowledge linking, task publication or reminder scheduling. Previously published tasks have an independent lifecycle.
- F01 project conversation and opted-in knowledge remain on the reviewed context path. F02 image review and consented recording stay in their existing flows. F03 research history and Studio report downloads remain separate from external dispatch.
- Persian ASR, speaker separation and automated suggestions remain blocked pending a separately admitted provider. Development readiness is 9/10 for F04 and 48/100 overall. Accepted live readiness is 0/100. F05 awaits instruction.
- Targeted local regression recorded 22 passed and 0 failed. Evidence includes Chromium at a 320 px viewport, SQLite restart and isolated backup/restore, Persian binary document fixtures and synthetic Opus validation. F01–F03 request paths used local fixtures.
- The Creator approved the future design direction. [Visual design plan](VISUAL_DESIGN_PLAN.md)

## F05 Creator Command Center and Commercial Control

- The designated Creator has one administration page with account search, lifecycle and session revocation, operator recovery, test plans, registration and plan-code workflows, model policy, usage, Guardian, health, release metadata and audit.
- Plan codes bind a single-use grant to one account in one database. Reissue, expiry, redemption and revocation are recorded. Local members can redeem test tiers. Isolated tenant operators issue grants in that tenant's database. The designated Creator does not administer customer databases from this page.
- Active plans enforce project, note, file, storage, workflow and meeting limits. Expired local grants use Free limits. Tenant expiration retains the existing blocked-login and operator renewal behavior. No plan enables external features without route and runtime admission.
- Actual provider spend, revenue, independently verified backup status and pending signed updates report unavailable. Guardian can stop inference, voice, vision, research, Studio, meeting recording, device actions and skill review. The visual plan and NEXUS reference are unchanged.
- Local build and 33 targeted regressions passed. Revised checks for backup, vision and research passed (5 cases). Final browser, customer-runtime and Persian-voice rechecks passed (3 cases). Coverage uses synthetic accounts, loopback or Unix-socket fixtures, Chromium and local SQLite.
- F05 development remains 7/10, overall development 48/100, and accepted live readiness 0/100. Live commercial enrollment, independent deployment and settlement approval remain pending. F06 awaits a separate instruction.


## F06 Security, Universal Access and Tenant Isolation

- Persian Gate submits credential fields directly from the browser with fixed same-origin navigation. Creator-assisted recovery delivers a private attachment. Session renewal rotates the current cookie and CSRF value. Browser Back rechecks authorization, and restored browser pages reload.
- The unapplied product-only Nginx candidate forwards to one protected Unix socket, replaces the client-IP header, strips forwarding headers, disables SSE buffering and rate-limits authentication. Existing TCP mode ignores client identity headers. The service rejects aliased state databases and enforces request size and receive time limits.
- Final local run passed 27 checks. Chromium covered desktop and narrow touch/RTL flows. An isolated Nginx 1.26.3 process with a disposable certificate verified the candidate proxy, and separate Node processes with Unix sockets covered tenant and credential fixtures. No physical browser, shared host or provider was tested.
- F06 remains 4/10 development. Overall development is 48/100 and accepted live operation remains 0/100. No changes were applied to staging or the private access policy. F07 awaits separate approval. [Live security gate](F06_LIVE_SECURITY_GATE.md)


## F07 and F08 SHADVERSE Cinematic Glass UI

- The existing application uses one shared glass and typography system. The revision covers guest discovery, Persian Gate, chat, Voice and Vision, Research, Studio, Workspace, Meetings, Guide, Creator administration, display settings and subscription comparison.
- The robot uses the existing CC0 point buffer, four visual states, the existing Web Audio envelope, adaptive rendering, reduced-motion handling and a Canvas 2D fallback. The distributable bundle retains third-party notices and imports no visual framework.
- The local build passed 25 functional regressions. Chromium checked 320, 375, 390, 768 and 1440 CSS px and captured eleven product views with synthetic data. WebGL state changes and sample amplitude, reduced motion and the Canvas fallback were exercised locally.
- Readiness is F07 5/10, F08 6/10, development 59/100 and live 0/100. Creator visual acceptance, physical devices, real provider admission and private staging remain pending. [Visual captures and contact sheet](deploy/shadverse/product/review/f07-f08/README.md)

## AI engine and Creator reporting

- Extended the existing OpenClaw policy registry and made the unmanaged bridge fail closed by default, including on localhost. The explicit test-only bridge is scoped to HTTP loopback. Provider telemetry carries its evidence category. No new live route was admitted.
- The NEXUS Command Center now includes measured period reports, CSV and Persian print. An isolated SQLite simulation verifies credit funding, reservation, reconciliation, refunds and emergency pause. Real settlement and paid dispatch are disabled. The chat composer adds local Codex prompt preparation and clears the narrow-screen dock while typing.
- Existing development readiness remains 59/100 using the published rubric. Accepted live readiness remains 0/100. The reported temporarily unrestricted staging perimeter, live Persian inference and physical-device voice acceptance remain pending. [Implementation and operator handoff](deploy/shadverse/product/AI_ENGINE_CONTROL_CENTER.md)

## Controlled live staging activation

- Added credential-free OpenRouter and Vercel AI Gateway catalog discovery and fresh pricing checks to existing OpenClaw route admission. Paid, ambiguous, stale and unreviewed cloud listings stay closed. Provider quota exhaustion retains the draft and reservation and triggers no automatic retry.
- Controlled staging remains pending. Workspace egress denied the HTTPS CONNECT before TLS, and this environment has no operator SSH identity. No provider, payment or staging setting was changed. [Operator procedure](deploy/shadverse/product/LIVE_ACTIVATION.md)

## Master product audit and personalized skills

- The [master specification](MASTER_PRODUCT_SPEC.md) classifies all product capabilities and preserves the existing Creator decisions. The [development checkpoint](DEVELOPMENT_CHECKPOINT.md) records exact continuation and the next local slice.
- Creators and customers share the private skill lifecycle with owner-selected evidence, revisions, explicit approval, read-only execution, version feedback, template import/export and rollback. OpenClaw installed-skill inventory and all existing live gates remain separate. [Personal skills](deploy/shadverse/product/PERSONAL_SKILLS.md)

## Business Intelligence staging candidate

The private local dashboard and operative limitations are recorded in [Business Intelligence](deploy/shadverse/product/BUSINESS_INTELLIGENCE.md). Live connector, device and provider acceptance remain pending under the [acceptance queue](LIVE_ACCEPTANCE_QUEUE.md).
