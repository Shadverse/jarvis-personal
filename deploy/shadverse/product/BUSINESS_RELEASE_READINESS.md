# Business release candidate for private staging

## Dependency manifest and resource envelope

| Tier | Runtime and purpose |
| --- | --- |
| Core | Supported pinned Node 24/26 with SQLite and worker threads, the existing Linux service user and protected SQLite state. No new npm runtime dependencies. |
| Build | Git, Bash, gzip, tar, SHA-256 and the repository's locked esbuild. Use the preapproved offline cache as in the staging runbook. |
| Review | Chromium and Playwright, extracted local Nginx for ingress proofs, FFmpeg and Tesseract with English and Persian assets for optional worker fixtures. |
| Optional office | Existing isolated Python probe with openpyxl for Excel and approved PyMuPDF licensing for PDF. Use the existing processor executable setting. Worker cap is 384 MiB each, with at most two concurrent jobs and an eight-second process deadline. Review third-party distribution terms with the operator. |
| Starting host budget | 2 vCPU, 2 GiB RAM and 2 GiB free protected storage are planning figures for a small synthetic product-only staging run. Size state and two backup copies from the actual ledger, snapshots and media. Qualify inference and optional workers separately. |

Installation uses the exact source commit, checksum and extracted offline build. Protect the separate staging service and database with owner-only permissions, approved private ingress and the existing Origin and CSRF checks. Use the dedicated service templates and [secure installation](PRIVATE_STAGING.md#prerequisites-and-isolation), then drill [backup and rollback](PRIVATE_STAGING.md#backup-recovery-and-rollback) on a copied state. Preserve the running production setup. Release signing and write activation remain operator decisions.

Verify the extracted build with the artifact's `SOURCE_COMMIT`. It identifies the product source revision, which precedes the commit containing the archive and review evidence. The local dependency qualification used Node 24.22.3, Python 3.12.14, openpyxl 3.1.5 and PyMuPDF 1.26.6. These results do not establish server compatibility or authorize distribution of optional worker dependencies.

## Commercial onboarding and OpenRouter

Exercise Creator and synthetic member invitations, account-bound codes, plan expiry, Free/Pro/Ultra entitlement selection, tenant-isolated customer runtimes, reauthentication, sign-out, account recovery and Creator administration. Leave payment, top-up and real billing closed. Business scheduling follows the existing workflow entitlement. Office formats are advertised only when the processor is configured and reports support.

Start with an empty model route allowlist and `dailySpendMicros: 0`. Use the [controlled activation procedure](LIVE_ACTIVATION.md) and [customer runtime boundary](CUSTOMER_RUNTIME.md). Before any future OpenRouter request, an operator must verify an explicit current model identifier, no-charge eligibility and quota, pricing freshness, account/region/terms/retention, secret-file custody, and effective denial of unknown-cost or paid fallback. Run the existing no-inference Gateway preflight and record exact evidence. This review authorizes no live inference, OAuth credentials, external sync or webhook ingestion.

## Device acceptance checklist

| Environment | Acceptance task |
| --- | --- |
| Physical iPhone Safari | Private HTTPS access, keyboard and RTL form scroll, download/PWA home-screen behavior, Persian local speech availability and permission/cancel recovery. |
| Physical Android Chrome | Touch drawer, upload and download, PWA navigation, microphone and camera denial or cleanup. |
| Tablet Safari/Chrome | Portrait and landscape, long table scroll, file picker, route back navigation and download behavior. |
| Windows/macOS/Linux | Exact Chrome/Edge, Safari or Firefox versions available to the operator. Check authentication, keyboard focus, dialogs, CSV and XLSX/PDF downloads where enabled, and offline fallback. |

Record actual OS, browser version, device and result. Chromium viewport emulation is local visual and functional evidence. Live staging ingress, storage custody, actual Safari and Android hardware, and provider admission remain separately gated.
