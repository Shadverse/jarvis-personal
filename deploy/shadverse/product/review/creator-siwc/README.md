# Creator SIWC deployment package

Release `jarvis-creator-siwc-10e601a5eb50`. Packaged source `10e601a5eb5055afe782d6d0f2340c9e584080e7`.

[Deployment bundle](creator-siwc-deploy.tar.gz) · [Rebuild source](jarvis-source.tar.gz) · [SHA-256 manifest](SHA256SUMS) · [Admission, installation and rollback](../../CREATOR_SIWC.md)

Bundle SHA-256 `a32ec40391ada3b119679d4af224f4e7ceeb56aa444582f8bd6fce509c9ae132`. The bundle includes the compiled product, checksum, exact source revision, closed review template and installer for the existing Creator systemd unit. Installation preserves the current empty policy, creates a SQLite snapshot in protected state and verifies the local product endpoint. No live server was accessed by this release verification.

| Verification | Result |
| --- | --- |
| Product test suite | 69 passed, zero failures or skips. |
| Extracted runtime | Two SIWC tests passed using a synthetic local Gateway. Tested default Luna, manual Astra, exactly three reservations per model per day, rejected requests, no app-level retry or fallback, role isolation and durable accounting holds. |
| Recovery | Extracted runtime reported the exact source hash, denied anonymous private access and public Gateway routing, and passed synthetic SQLite backup and rollback. |
| Build and installer | Two builds produced identical runtime and source archives with Node 24.22.3 and esbuild 0.28.2. The outer and nested digests, extracted installer syntax and deliberately closed policy template were verified locally. |
| Live activation | Held pending exact account, supported location, included allowance and Gateway single-dispatch evidence. No inference charges. |

Rebuild the inner source and runtime archives by running `bash deploy/shadverse/product/release-template/pack-runtime.sh 10e601a5eb5055afe782d6d0f2340c9e584080e7 /absolute/new-directory /absolute/node_modules` from the trusted repository. The bundle contains no provider credentials, policy evidence or user state.
