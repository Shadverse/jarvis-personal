# Product unification acceptance

The product boundary is the application in deploy/shadverse/product and the existing authenticated OpenClaw adapter. The wider OpenClaw monorepo is an upstream dependency. Preserve its existing contracts. No new real-device attachments accompanied the directive. Earlier browser captures provide the baseline below; these cannot establish physical-device acceptance.

The principal defects in the existing code were separate signed-in shell renderers, repeated route allowlists, workspace navigation duplicated inside the page and history that recorded top-level pages only. Subpage controls could therefore change the displayed route without a reproducible URL. Business forms required navigating past the dashboard and the voice state conflated provider readiness with connection. The new shared shell uses one route allowlist for navigation, Persian Gate destinations, active state and history. Existing app endpoints remain their authority.

## Route and workflow matrix

| Route or group | Primary controls and persistence | Admission | Local proof source |
| --- | --- | --- | --- |
| Guest discovery, previews, /guide | Capability catalog, language, contextual Persian Gate | Guest metadata only | auth and access boundary suites |
| /login and contextual Gate | Password visibility, remember device, one-time activation and recovery | Existing private invite and account | auth and account recovery suites |
| Home and chat | Draft, streaming, stop, approved routes, thread and private context | Session and model policy | assistant, workspace and voice fixtures |
| Voice | Local recognition/playback, mic readiness and interruption | Existing browser and model gates | persian-voice fixture |
| Workspace / Projects | Create and edit, tasks, reminders, search, scheduled summaries | Owner and plan quota | actions, workspace-integration and workflows |
| Workspace / History | Local drafts, export and text-thread handoff | Session | workspace fixtures and authenticated route navigation |
| Workspace / Memory | Add, revise, export, scoped retrieval and consent | Owner and project boundary | memory, adaptive-intelligence, workspace |
| Workspace / Skills | Evidence review, proposal, approval, run brief and history | Owner, version and exact consent | personal-skills, evidence-history and skill-lifecycle |
| Workspace / Files and Gallery | Pick local data, private upload/preview, OCR, download and delete | Owner, project and storage quota | workspace-integration, documents and local-processing |
| Vision | Local preview/capture, rotation, permission feedback and conditional submission | Creator plus restricted inference admission | vision fixture. Physical cameras and live models separate |
| Research | Sources, stop, history, citations and project filter | Creator, reviewed external policy | research fixture. Actual search separate |
| Studio | Private asset preparation, media jobs, cancellation and downloads | Creator, consent and zero-cost policy | studio and local-processing |
| Meetings | Create project shortcut, manual meeting, recording, notes and follow-ups | Owner, plan and explicit consent | meeting audio, adapter and workspace fixtures |
| Business | Context switch, quick financial entry, private ledger, reports and XLSX/CSV/PDF | Owner, current plan and optional workers | business integration and copied recovery |
| Plans | Free, Pro and Ultra displays and account-bound grants | Session, tenant and existing code workflow | authorization and customer-runtime fixtures |
| Settings and instruments | Language, accessibility, diagnostics and device permissions | Existing session/device boundary | auth, devices and visual/manual review |
| Creator command center | Measured KPIs, plans, accounts, invitations, audit, reports and Guardian | Creator administrator. Backend role checks remain authoritative | auth, reports and access boundary suites |
| Deep links and Back | Registry validation, active destination and refreshed session | Route admission before rendering | auth browser test |

[Template controls and endpoint index](INTERACTION_SOURCE_INDEX.md)

## External dependencies and acceptance limits

- Google OAuth is unavailable. No Google control or callback is enabled. The required implementation must bind a separately verified Google subject to a preauthorized local account, preserve the current single-use invitation/role/tenant rules, verify issuer, audience, state, nonce and PKCE, and issue the existing product session only after successful server-side checks. The private operator must supply an approved OAuth client, exact HTTPS redirect URI and identity/retention policy. OAuth linking and the callback implementation are still outstanding.
- Model-assisted financial extraction, live external research and inference, live Vision, provider generation, and meeting participation or transcription remain gated. Quick entries exercise existing manual write and reports. Synthetic fixtures cannot prove external inference or real provider charges.
- Physical iOS/Safari keyboard and safe-area checks, real devices, live ingress and deployed storage checks remain pending. Automated browser evidence also does not establish full screen-reader conformance or exhaustive testing of every control.
