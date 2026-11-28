# Offline build and release preparation

The source snapshot is reproducible. It is a review input for the final release candidate. Product-level gates in MASTER_STATUS.md and LIVE_ACCEPTANCE_QUEUE.md remain authoritative.

## Build and verify locally

From the pinned repository checkout, run the following with an absolute, unused output directory. The archive uses only committed files from the exact supplied commit. The allowlist excludes worktree state, review images, art tools, generated output, environment files, and private media. Bundled identity geometry is the generic MakeHuman CC0 asset documented in RENDERING.md.

```sh
bash deploy/shadverse/product/release-template/pack.sh FULL_GIT_COMMIT /private/shadverse-review
cd /private/shadverse-review
sha256sum -c SHA256SUMS
```

The archive contains the pinned product source and the repository dependency and package-manager locks. For an offline build, provision the pinned Node version range and the package's locked esbuild dependency in an already approved package cache. Use the lock and full pinned checkout to provision additional test dependencies, including Chromium and the optional Python reader/writer packages. The source artifact carries no dependency binaries, caches, provider secrets or user state. The full OpenClaw source is pinned by the same commit in the repository. It is not bundled into the product source snapshot.

Build with `node deploy/shadverse/product/build.mjs`. Use RELEASE_CENTER.md for Ed25519 signing, health, SQLite backup and controlled schema preparation, and rollback. Do not point the app at a prepared copy or roll back a running service without its separately approved procedure.

## Operating templates for review

`release-template` contains example systemd manifests for Creator and isolated customer instances, environment templates, and a reverse-proxy template for `jarvis.shadverse.ir`. They are review inputs. Use distinct OS identities and socket groups for customer instances. Keep upstream services, provider credentials, pairing credentials and review data out of the archive. A first-run Creator uses owner-only SQLite and loopback. A customer accepts requests only through its per-tenant Unix socket and exact HTTPS hostname.

Local notes, documents, task workflows, gated manual meetings and local Studio reports are the supported offline slice. Inference remains provider-dependent. Customer inference, guest trials, billing, external generation, executable skills and unapproved connectors remain disabled. See CUSTOMER_RUNTIME.md for Free, Pro and Ultra entitlements and the tenant access procedure. Use CONVERSATION_LATENCY.md for diagnostic evidence and physical-device measurements. Review every remaining acceptance requirement before final candidate signing.
