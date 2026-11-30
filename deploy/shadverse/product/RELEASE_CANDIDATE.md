# Offline build and release preparation

The source snapshot is reproducible. It is a review input for the final release candidate. Product-level gates in MASTER_STATUS.md and LIVE_ACCEPTANCE_QUEUE.md remain authoritative.

## Build and verify locally

From the pinned repository checkout, run the following with an absolute, unused output directory. The archive uses only committed files from the exact supplied commit. The allowlist excludes worktree state, review images, art tools, generated output, environment files, and private media. Bundled runtime identity assets include the approved robot and Tehran artwork. No personal face data or account state is packaged.

```sh
bash deploy/shadverse/product/release-template/pack.sh FULL_GIT_COMMIT /private/shadverse-review
cd /private/shadverse-review
sha256sum -c SHA256SUMS
```

The archive contains the pinned product source and the repository dependency and package-manager locks. For an offline build, provision the pinned Node version range and the package's locked esbuild dependency in an already approved package cache. Use the lock and full pinned checkout to provision additional test dependencies, including Chromium and the optional Python reader/writer packages. The source artifact carries no dependency binaries, caches, provider secrets or user state. The full OpenClaw source is pinned by the same commit in the repository. It is not bundled into the product source snapshot.

Build with `node deploy/shadverse/product/build.mjs`. Use RELEASE_CENTER.md for Ed25519 signing, health, SQLite backup and controlled schema preparation, and rollback. Do not point the app at a prepared copy or roll back a running service without its separately approved procedure.

## GC-01 private staging review

The candidate contains the Guide Center, Persian admission matrix and private staging runbook. The Creator reported the GC-01 instance is running privately. Leave that service and its IP restriction in place pending a separate deployment decision. The staging flow starts with a closed zero-spend model policy. Signed release verification and final distribution remain independently gated. [Guide Center](GUIDE_CENTER.md) · [Persian readiness](PERSIAN_READINESS.md) · [Private staging](PRIVATE_STAGING.md) · [Functional update and rollback](FUNCTIONAL_RECOVERY.md)

## Operating templates for review

`release-template` contains example systemd manifests for Creator and isolated customer instances, environment templates, and a reverse-proxy template for `jarvis.shadverse.ir`. They are review inputs. Use distinct OS identities and socket groups for customer instances. Keep upstream services, provider credentials, pairing credentials and review data out of the archive. A first-run Creator uses owner-only SQLite and loopback. A customer accepts requests only through its per-tenant Unix socket and exact HTTPS hostname.

Local notes, documents, task workflows, gated manual meetings, private foreground audio and local Studio reports are the supported offline slice. Inference remains provider-dependent. Customer inference, guest trials, billing, external generation, executable skills and unapproved connectors remain disabled. See CUSTOMER_RUNTIME.md for Free, Pro and Ultra entitlements and the tenant access procedure. Use CONVERSATION_LATENCY.md for diagnostic evidence and physical-device measurements. Review every remaining acceptance requirement before final candidate signing.

## Meeting readiness and carry-forward gates

| Area | Local evidence | Required before final release |
| --- | --- | --- |
| Foreground capture | Chromium generated actual WebM/Opus from a synthetic microphone. Tests exercise explicit consent, denial, pause, resume, stop, cancel, tab hiding, navigation and logout. | Confirm device-specific permission and teardown on approved real desktop and mobile browsers. Expect background suspension and visibly report interrupted takes. |
| Audio and tenant boundaries | HTTP checks cover exact owner and session, consent withdrawal, replay, ordered chunks, entitlement changes, Guardian stop, Pro/Ultra quota and cascade deletion. | Review isolated service UIDs, proxy routing, access logs and storage custody in an authorized test environment. |
| Meeting outputs | Exact manual transcript and citations, independent DOCX reads, scoped search, approved tasks and reminders, and project knowledge revocation are locally verified. | Review the real operating retention policy and accept output across supported devices. |
| Processing and integrations | Exact-source processing review is provider-disabled. The existing local MCP probe aborts on revoked, replaced or expired authorization. | Approve an exact zero-cost route and verify licenses, permissions, data handling and cancellation before enabling transcription, executable skills, outside connectors or creative providers. |
| Backup and rollback | Workspace uploads, generated reports and ordered audio bytes survive SQLite restore. Active takes and sessions are invalidated on the restored copy. | Run an operator drill with approved storage custody and a trusted signing key. Revise backup retention separately from live deletion. |

The captured file is a private attachment. Upload enforces type selection, an initial WebM header, size and ordering. The opt-in isolated Linux validator then checks the WebM container and decodes Opus before an audio processing contract can pass. An unconfigured validator blocks audio processing. An interrupted take can contain only the server-accepted prefix. A foreground client learns about remote pause or revocation during the next upload or heartbeat.

For targeted offline regression, build the product and run:

```sh
node deploy/shadverse/product/build.mjs
node --test --test-concurrency=1 deploy/shadverse/product/tests/{assistant,auth,customer-runtime,device-actions,devices,documents,mcp-authorization,meeting-adapter-contract,meeting-audio-validation,meeting-audio,persian-voice,release,studio,vision,workspace-integration}.test.mjs
```

Final signing and distribution require a separately accepted visual milestone, approved physical-device and provider results, and an operator recovery drill. No infrastructure or domain changes are part of this engineering snapshot.


### Remaining capability inventory

- **VERIFIED LOCAL:** isolated codec validation, Chromium fixture capture, source and audience contracts, Studio reports, pinned skill review, emergency cancellation, tenant boundaries, and offline recovery.
- **LIVE PENDING:** supported physical microphones, WebM playback and teardown on real desktop and mobile, Windows paired-device notification, proxy and storage isolation on an approved host, and operator recovery custody.
- **PROVIDER BLOCKED:** Persian recognition and diarization, visual interpretation, private and public meeting participation, moderation, executable skills and external creative providers. No provider-dependent work can dispatch.
- **MISSING:** reviewed executable skill runtime and authorized external transcription, diarization, and creative adapters. Billing and customer AI remain disabled.
- **CREATOR APPROVAL PENDING:** final visual design and release signing. See [visual handoff](VISUAL_HANDOFF.md).

For the current business candidate, use the [business release readiness checklist](BUSINESS_RELEASE_READINESS.md).
