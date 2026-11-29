# SHADVERSE JARVIS master product specification

This is the authoritative functional specification for the SHADVERSE product layer on OpenClaw. [Creator decisions](CREATOR_DECISIONS.md) govern authority. [Development checkpoint](DEVELOPMENT_CHECKPOINT.md) records the continuation point, [live acceptance queue](LIVE_ACCEPTANCE_QUEUE.md) records operational gates, and [product readiness](PRODUCT_READINESS.md) retains the historical scoring rubric. A reported staging launch is insufficient to establish accepted functionality.

## Product and continuity contract

- The Persian Gate, RTL workspace, mobile navigation and branded session remain the entry points. Creator and commercial members use the same product implementation for private workspace, memory and personalized skills. Creator administration requires the designated Creator identity. Commercial instances retain separate OS identities, state, Gateway credentials and origin.
- Conversations, notes, project tasks, files, meetings and skills are private to their authenticated owner. Retrieval and reuse follow explicit consent and scope. Session identity is the trusted identity signal. Inferred preferences do not establish identity or grant access. A user's choices and corrections must be inspectable and revocable.
- OpenClaw remains the inference and installed-skill infrastructure. Product modules preserve independent admission for text, research, voice, vision, devices and Studio. Tagged model availability, authorization and pricing are independent. Only an officially eligible, enforced zero-cost route can be admitted. Unknown costs and paid fallback are blocked.
- Keep Free, Pro and Ultra entitlement rules, account-bound registration and plan codes, and the pending live settlement boundary. Cost simulation is labeled; real revenue and margins remain unavailable without authorized records.
- Preserve consent before audio capture, private storage, scoped file analysis, Guardian, rate limits, token reservation and rollback. Use additive schema changes. Existing visual direction, source attribution, private assets and deployment approvals remain under Creator control.

## Repository review and owning surfaces

The reviewed product boundary is `deploy/shadverse/product`, its release templates, browser and integration fixtures, historical milestones, readiness and security evidence. Upstream OpenClaw agent, skill, Gateway and provider surfaces were checked for integration contracts. Native apps, channel plugins, extension catalog and upstream test trees remain dependencies outside the product implementation. This is a repository architecture and product evidence review, with focused verification of affected paths.

| Area | Implementation and continuity evidence |
| --- | --- |
| Session, entitlements and tenancy | [Functional recovery](deploy/shadverse/product/FUNCTIONAL_RECOVERY.md), [Customer runtime](deploy/shadverse/product/CUSTOMER_RUNTIME.md), [F06 security gate](F06_LIVE_SECURITY_GATE.md) |
| Intelligence, memory and provider admission | [Intelligence core](deploy/shadverse/product/INTELLIGENCE_CORE.md), [Provider policy](deploy/shadverse/product/MODEL_POLICY.md), [Live activation](deploy/shadverse/product/LIVE_ACTIVATION.md), [upstream capability map](UPSTREAM_CAPABILITY_MAP.md) |
| Skills and workflows | [OpenClaw Skills](docs/tools/skills.md), [installed inventory](deploy/shadverse/product/SKILL_INVENTORY.md), [private skills](deploy/shadverse/product/PERSONAL_SKILLS.md) |
| Workspace and modalities | [Functional milestones](MASTER_STATUS.md), [Documents](deploy/shadverse/product/DOCUMENT_PROCESSING.md), [Research](deploy/shadverse/product/RESEARCH.md), [Meetings](deploy/shadverse/product/MEETINGS.md), [Voice and devices](deploy/shadverse/product/VOICE_VISION_DEVICES.md) |
| Commercial controls, reporting and delivery | [Command Center](deploy/shadverse/product/AI_ENGINE_CONTROL_CENTER.md), [Release Center](deploy/shadverse/product/RELEASE_CENTER.md), [Visual handoff](deploy/shadverse/product/VISUAL_HANDOFF.md) |

## Product completion matrix

`VERIFIED LIVE` requires recorded successful acceptance on authorized infrastructure with actual accounts, providers or physical devices as applicable. `IMPLEMENTED AND LOCALLY TESTED` means a working, tested product path with local evidence. `PARTIALLY IMPLEMENTED` includes a working subset with named functional gaps. `MISSING` means there is no product path. `BLOCKED` means the named acceptance or implementation is gated by unavailable authority/infrastructure. No row is VERIFIED LIVE in this checkpoint.

| Capability | Classification | Evidence and open gap |
| --- | --- | --- |
| Persistent user memory | IMPLEMENTED AND LOCALLY TESTED | Private personal/project notes, explicit context retrieval, persistence, and conversation history. Live inference consent and persistence proof pending. |
| Adaptive user recognition | PARTIALLY IMPLEMENTED | Persistent scoped profile supports eight editable categories, confirmed facts, explicit saving of labeled inferences, disabling and deletion. Identity remains session-based. AI-assisted recognition remains pending. |
| Personalized working-style intelligence | PARTIALLY IMPLEMENTED | Rule-based discovery finds repeated terms in consented preference notes and cues in historical requests. Scoped suggestions can use current approved skills and confirmed profile terms. Learning beyond these deterministic patterns remains pending. |
| Adaptive Skill Engine | PARTIALLY IMPLEMENTED | Rule-based discovery from authorized history, duplicate detection, improvement proposals, relevance scoring, version comparison, outcome reporting, expiring approval and evidence revalidation are locally tested. AI-assisted discovery and execution of reviewed tools remain pending. Installed OpenClaw skill inventory/review remains a separate administrative control. |
| Multi-model AI Engine | IMPLEMENTED AND LOCALLY TESTED | Scoped routing, health, local limits, metering, fallback gating and read-only cloud discovery. Real approved route and receipts pending. |
| Persian conversational intelligence | PARTIALLY IMPLEMENTED | RTL interface, streamed text, history, explicit memory/project context and Codex prompt preparation tested with fixtures. Persian quality and metering on a real approved route pending. |
| Voice assistant | PARTIALLY IMPLEMENTED | Foreground browser recognition/synthesis, interruption, fallback and a passive local Persian compatibility check are tested with fixtures. Physical iPhone Persian engine and actual conversation pending. |
| Image, document and file analysis | PARTIALLY IMPLEMENTED | Private file custody, supported formats and extraction/reporting tested. Restricted vision uses a synthetic route; real image inference and OCR are pending. |
| Project and task management | IMPLEMENTED AND LOCALLY TESTED | Owned projects, task creation/edit/completion and scoped search; persisted through restart. |
| Research capabilities | PARTIALLY IMPLEMENTED | Restricted Gateway adapter, citation handling and private history tested. Approved live source retrieval pending. |
| Meetings and reminders | PARTIALLY IMPLEMENTED | Consented capture, manual transcripts, reminders/acknowledgement and audio validation tested locally. Automatic Persian ASR and speaker separation are blocked pending an admitted adapter. |
| User management | IMPLEMENTED AND LOCALLY TESTED | Designated Creator controls, recovery, suspension, revocation and session rotation. Live operating drill pending. |
| Free, Pro and Ultra subscriptions | PARTIALLY IMPLEMENTED | Local terms, codes, tier limits and entitlement checks. Live commercial onboarding, payment and settlement require separate authorization. |
| Registration codes | IMPLEMENTED AND LOCALLY TESTED | Expiring single-use registration plus separate account-bound plan code redemption and revocation. |
| Central administration | IMPLEMENTED AND LOCALLY TESTED | User/model monitoring, measured local metrics, report windows, CSV, Persian print and Guardian. Live source and service health pending. |
| Usage and financial controls | PARTIALLY IMPLEMENTED | Reservation, measured receipts, zero-spend gate and isolated settlement simulation. Actual finance connector and revenue remain unavailable. |
| Security and tenant isolation | PARTIALLY IMPLEMENTED | Local cookie/CSRF/auth, rate, OS/runtime configuration tests, private owner boundaries and copied recovery. Live perimeter, encrypted storage and tenant deployment remain blocked by operator access. |

## Adaptive Skill Engine requirements

The first release slice discovers candidates from owned records on request, with explicit per-source selection and memory opt-in. Each private skill version records the run recipe, source types, source IDs, recorded times, evidence pins, deterministic guidance, required permissions, constraints and confidence. A new, imported, evolved or restored version starts inactive. The owner can approve the current version and revoke approval. Execution revalidates evidence, rejects stale revisions and produces a local read-only brief. Further evolution is user-triggered and creates a distinct immutable version. A rollback creates a new draft. Portable exports contain recipe metadata, and importing requires new evidence from the importing account.

Phase II adds bounded retrospective analysis with explicit authorization per source class and exact personal/project scope. Conversation memory contributes recorded user requests, project memory contributes owned completed tasks, experience memory contributes evidence of workflow runs, skill memory holds immutable recipes and outcomes, and the user profile holds inspectable confirmed facts or labeled inferences. The provider-independent analyzer proposes drafts from these inputs. A proposal, an inference or a relevance score grants no execution authority. Version approval expires after 30 days and available evidence is revalidated. Confirmed enabled preference terms can only adjust local relevance. Recognized Persian chat or speech commands go to the local consent view before model dispatch.

Persian browser speech readiness can be checked without opening the microphone, playing speech or calling a provider. Results describe reported device capability. Physical iPhone and approved Persian provider acceptance remain pending. Tool-backed execution requires independent verified runtime and permission admission. An installed `SKILL.md`, imported recipe or proposed instruction cannot grant tool permissions, access another tenant, dispatch a model or incur charges. See [private skill design and limits](deploy/shadverse/product/PERSONAL_SKILLS.md).
