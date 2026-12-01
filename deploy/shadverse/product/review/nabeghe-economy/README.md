# Nabeghe economy private staging package

Release `jarvis-nabeghe-economy-29df67a873be`. Packaged source `29df67a873be7f8a406ac621d603923cce9e4b0d`, based on deployed source `87708e5cd5799e0ae25cc6c464271a12a957cb12`.

[Runtime package](jarvis-runtime.tar.gz) · [Source package](jarvis-source.tar.gz) · [Checksums](SHA256SUMS) · [Deployment and admission blockers](../../NABEGHE_ECONOMY.md)

The runtime SHA-256 is `58370a5ba5935bfee4527a461f244c14f015a2b0b1b60ed42e80bdac8c7df712`. The package contains no credential, state, provider balance or approved pricing. The alias remains closed by product admission. Installation requires separate approval.

| Verification | Result |
| --- | --- |
| Focused suite | 12 passed. Covered the legacy paid and free model routes, Creator authorization, reporting, accounting and recovery. |
| Extracted runtime | Six economy and paid-route tests passed with synthetic responses. The configured economy attempt reached no upstream, including with a valid legacy paid budget. |
| Archive integrity | Two builds produced identical runtime and source archives with Node 24.22.3 and esbuild 0.28.2. Extracted runtime reported exact source provenance, denied anonymous private paths, and passed synthetic SQLite backup and rollback. |
| Live provider | Account catalog and authoritative chat billing evidence remain unverified. No paid request and no deployment. |

Rebuild with `bash deploy/shadverse/product/release-template/pack-runtime.sh 29df67a873be7f8a406ac621d603923cce9e4b0d /absolute/new-directory /absolute/node_modules` from the trusted repository and verify both digests with `sha256sum -c SHA256SUMS`.
