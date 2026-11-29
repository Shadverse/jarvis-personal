# SHADVERSE JARVIS functional completion candidate

Phase XIV continued from the verified Phase XIII commit `e546b213453d7086ccc0dc0224ba2cbae68913d0`. The product matrix records what can be exercised today and which independent activities need real acceptance. [Master product specification](../../../MASTER_PRODUCT_SPEC.md) · [Development checkpoint](../../../DEVELOPMENT_CHECKPOINT.md)

| Phase | Implemented and locally tested | Partial, missing or externally blocked |
| --- | --- | --- |
| VI · Personal intelligence | Owner-scoped notes, project and conversation context, editable profile and explicit consent, working-style discovery, approved skill suggestions, export, deletion and a nondeleting recency window for suggestions | Provider-assisted learning remains missing. Live Persian inference and contextual retention under an admitted provider remain blocked. |
| VII · Voice and devices | Foreground voice controller, cancellation and text fallback, Persian device readiness, microphone/camera permission status, screen capability and paired-device admission controls | Physical Safari/Chrome Persian ASR/TTS and camera/screen tests remain blocked pending device access. Unsupported OS capabilities have no simulated execution. Native tool execution remains gated. |
| VIII · Multimodal | Private files, local text and spreadsheet analysis, optional binary extraction, camera/screen preview, isolated Vision transport with synthetic fixtures | OCR is available through the Phase XIV local path below. Image and screen inference and contextual visual follow-ups need an approved, zero-cost, restricted live Vision route. |
| IX · Productivity and research | Projects, tasks, reminders, consented audio capture, editable manual transcripts, local UTF-8 minutes with citations, reviewed local workflows and reports | Automatic Persian transcription and diarization, live research source retrieval and autonomous external workflow execution remain blocked. |
| X · Creative Studio | Private report jobs, downloadable assets with verified digests, owner-isolated history and adapter admission | Phase XIV adds conventional editing in the existing private project workspace. Image, video and audio generation and advanced editing remain unavailable. |
| XI · Commercial | FREE/PRO/ULTRA test admission, account-bound codes, term reporting, credit limits, administration, backup and recovery | Live provisioning, subscription-based provider routing for real tenants, billing, settlement and actual revenue remain gated. |
| XII · Integration and quality | Product regression, isolated tenant services, real local Nginx, copied recovery, offline archive integrity and pinned source build | Live perimeter, encrypted host storage, an operator rollback drill and physical browser acceptance are pending. |
| XIII · Visual review | Existing Persian-first glass layout and renderer retained for Creator comparison | Chromium passed at five widths, with motion and reduced-motion fallback. Creator visual approval remains pending. [Actual browser captures](review/master-functional-preview/README.md) |
| XIV · Local Studio and OCR | Private image resize/crop/conversion, two-clip video composition and timed Persian captions, audio trim/gain/export, indexed Persian and English OCR, and local Office reports. [Sample outputs](review/phase-xiv/README.md) | Short single-cue and two-clip jobs only. Physical host qualification, generative models and advanced timeline editing remain open. [Dependencies and limits](LOCAL_MEDIA_AND_OCR.md) |
| XIV · Assistant integration | Consent-scoped draft context and approved skill suggestions without a provider. Reviewed Persian reminders use the existing owner-scoped task actions. | Provider-assisted learning and live skill calls remain gated. |

No capability received verified-live status in this review. Fixture accounts and upstream responses remain synthetic. No paid service, deployment, provider grant, raw organizational data or user hardware was used.

## Verified implementation commits

| Phase | Commit |
| --- | --- |
| VI | `1e90413db255b30be8675304f66a6a9c47a3637c` |
| VII | `9ef73f2f631a72536aef93f4a449c3bf2b156a34` |
| VIII | `50952eb5475abb2bd4058c6e9ed6709e190fcd4d` |
| IX | `8e4c75d3b16364060c5ee704d5208298203d4cef` |
| X | `645e4ef6c716087c83adc017181f9099e7a57607` |
| XI | `8bf59fb70dec6fb1039b3fd23f648114975b0932` |
| XII | `b9699643420e7363fa55d72e82d09facb4764b51` |
| XIII | `e546b213453d7086ccc0dc0224ba2cbae68913d0` |

## Local verification

Phase XIV passed the full product build and regression on Node v24.22.3 with 62 tests and no failures or skips. The worker fixture ran as required, not skipped. It used real local FFmpeg, Poppler and Tesseract, synthetic source files, authenticated product endpoints, Chromium and independent output readers. See the [sample checksums](review/phase-xiv/SHA256SUMS) and [resource and license evidence](LOCAL_MEDIA_AND_OCR.md).

The full product build and regression on Node v24.22.3 passed 61 tests with zero failures or skips. Coverage includes the Nginx ingress process, isolated tenants, release signing and copied rollback fixtures, zero-spend enforcement and mobile workspace. The functional build `8bf59fb70dec6fb1039b3fd23f648114975b0932` produced byte-identical source archives in two builds. SHA-256 `da6daa0b25cce8d51b55a2b0fcadbfa13f90eaf7b57f5f5d1bcc27e0ae389451`. The archive excluded local reviews, private state and environment files and rebuilt with the existing dependency cache. This checksum is for the functional build and changes when documentation changes.

## Capacity and deployment prerequisites

Start from the signed, independently approved release procedure only after Creator approval. The product-only private staging estimate is 2 vCPU, 2 GiB RAM and 2 GiB of free encrypted storage, with separate space for the checkout, cache, retained recordings and two backup copies. These are planning figures. Optional media, OCR, document/audio workers and OpenClaw need separate target measurements. Phase XIV measured synthetic workloads on the local Linux host with two-core affinity. [Worker measurements](LOCAL_MEDIA_AND_OCR.md#capacity-and-protection) The core runtime uses the supported Node 24 or 26 range with `node:sqlite`. Build dependencies, supported version ranges, systemd service boundaries, Nginx integration, snapshot custody and verification steps are in the private staging runbook. [Private staging prerequisites](PRIVATE_STAGING.md#prerequisites-and-isolation) · [Release verification](RELEASE_CENTER.md)

The first operational step after separate approval is a product-only, loopback/private-host acceptance on disposable state. Verify isolation, ingress, logs and rollback before admission of any provider or OpenClaw tool. Physical device acceptance and each inference class remain separate. [Acceptance queue](../../../LIVE_ACCEPTANCE_QUEUE.md) · [Skill runtime gates](SKILL_SECURITY_READINESS.md) · [Cloud activation](LIVE_ACTIVATION.md)
