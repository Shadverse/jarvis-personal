# SHADVERSE JARVIS unification candidate

Application source revision 949b5cbf8399aca5b6ab81ef7a1a6372f92b028d. Release identifier **jarvis-unification-20261130-949b5cbf8399**. Creator acceptance is pending.

## Browser evidence

- [Desktop contact sheet](desktop-contact.jpg) · [Desktop before and after](desktop-before-after.jpg)
- [Mobile contact sheet](mobile-contact.jpg) · [Mobile before and after](mobile-before-after.jpg) · [Tablet contact sheet](tablet-contact.jpg)
- [80 browser captures at original resolution](browser-captures.zip)

The 35 desktop, 36 mobile and 9 tablet captures are actual Chromium composites from isolated synthetic sessions. The comparison uses previously retained browser evidence for the affected screens and the previous pinned Business visual review. DPR, viewport and scroll positions can differ between the two sets. Captures were taken from the implementation worktree before the final Git revision was stamped. The new screenshots verify the exercised routes at 1440 × 900, 390 × 844 and 768 × 1024 CSS pixels. They record visual state and horizontal layout in the harness. They do not attest to physical iPhone, Safari keyboard, GPU or screen-reader behavior.

## Package and scope

- [Runnable archive](jarvis-runtime.tar.gz) · [Reproducible source](jarvis-source.tar.gz) · [SHA-256](SHA256SUMS) · [Source revision](SOURCE_COMMIT)
- [PowerShell, SSH and rollback](../../UNIFICATION_STAGING.md)
- [Route and workflow acceptance matrix](ACCEPTANCE.md) · [Interaction and endpoint source index](INTERACTION_SOURCE_INDEX.md)

The archives matched across two builds. An isolated extracted runtime verified the exact application revision, HTTP 401 on private session, business and Creator reporting endpoints, a closed public Gateway path, and successful SQLite health, backup and rollback checks. The archive is a private review candidate. No live service was modified.

## Acceptance classification

- **PASS, local.** Shared signed-in navigation, deep links and Back, normal password/invitation flow, Creator role visibility and backend tenant boundaries. Business quick entry updates the stored ledger and recomputes financial totals. The visual pass exercised the existing local Vision, Studio, Workspace, meetings, reports and Persian interfaces covered by the synthetic fixtures.
- **BLOCKED, external acceptance.** Physical devices, live service access, model-assisted transaction workflows, real external search or inference, generative media, and live transcription await their corresponding operator access and provider approvals. Existing disabled states remain in force.
- **FAIL, incomplete.** Google account linking and OAuth callback remain unimplemented. The control inventory is broader than the exercised test cases. Exhaustive per-control and assistive-technology certification remains incomplete. Creator visual approval has not been granted.

## Additional verification

The independent visual harness passed 24 Persian screen and viewport checks, including contrast, English navigation, offline fallback, reduced motion and synthetic microphone-track cleanup. [Mobile performance and Canvas fallback](PERFORMANCE.md)

The navigation pass initially exposed a stale URL when a private note opened the conversation. Direct transitions now record their destination before rendering. Earlier workspace fixture runs also observed the guest screen during asynchronous logout. The fixture now waits for either the guest entry or the password form before signing in again. The legacy visual fixture now selects Gallery through the shared drawer.

The final complete serial regression passed **64 of 64** product tests with no failures, skips or cancellations. Coverage includes Nginx fixture, auth, restart persistence, tenant separation, release and rollback, calculation and export, approved-route limits, synthetic speech, media processing and English/Persian OCR.
