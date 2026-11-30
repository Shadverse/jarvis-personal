# Nabeghe private staging package

Release identifier **jarvis-nabeghe-87708e5cd579**. Packaged source `87708e5cd5799e0ae25cc6c464271a12a957cb12`, based on the Creator-approved UI revision `a8b58dbe2e784c9a54193ca745a30d4233e1813b`.

[Runtime archive](jarvis-runtime.tar.gz) · [Source archive](jarvis-source.tar.gz) · [SHA-256 checksums](SHA256SUMS) · [Exact source](SOURCE_COMMIT) · [Deployment and rollback](../../NABEGHE_STAGING.md)

The runtime SHA-256 is `7c0b9b77aa7a4fe01afedf08abc5750f252d3fc697b4fe9bac8e0c3129ae85fd`. Compare against the pinned value before transfer or startup. The package contains compiled product assets. It excludes state, credentials and service configuration. The existing Node runtime, Gateway and private ingress stay under operator control.

## Verification evidence

| Check | Local result |
| --- | --- |
| Product regression | 67 passed, zero failures and zero skips, including private Nginx, auth, conversation, memory, workspace, media and recovery checks. |
| Exact extracted runtime | Three paid-route tests passed against a synthetic loopback Gateway. The Persian budget form, role and CSRF checks, activation, token settlement, replay denial, four budget ceilings, UTC rollover and emergency cancellation were exercised. |
| Closed startup and recovery | Exact source hash, anonymous denial, unavailable public Gateway route, generated SQLite backup and isolated rollback passed on the extracted runtime. |
| Reproducible build | Two builds with Node 24.22.3 and esbuild 0.28.2 were byte-identical. Both published archives verified against the manifest. |
| Live provider | Pending. The Creator reported a successful Persian request from the authorized server. This package verification used mocks throughout and incurred no provider charges. |

The operator must verify the effective paid agent, current IRR tariffs and provider metering before the Creator approves any budget. The archive ships with no positive budget or approved paid policy. Production and staging were not modified.

Rebuild with `bash deploy/shadverse/product/release-template/pack-runtime.sh 87708e5cd5799e0ae25cc6c464271a12a957cb12 /absolute/new-directory /absolute/node_modules` from the trusted repository, with esbuild 0.28.2 installed. Verify the two archive digests with `sha256sum -c SHA256SUMS`. To repeat the closed startup smoke on a local test machine, extract the runtime to a fresh directory and run `node verify-runtime.mjs /absolute/extracted/product 87708e5cd5799e0ae25cc6c464271a12a957cb12`.
