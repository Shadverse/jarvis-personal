# Private staging release

Release identifier **jarvis-private-20261130-09a40afdb99b**. Approved application revision [09a40afdb99b55909efeecae1177dab1acf8d531](https://github.com/Shadverse/jarvis-personal/commit/09a40afdb99b55909efeecae1177dab1acf8d531).

[Ready-to-run archive](jarvis-runtime.tar.gz) · [Rebuild source](jarvis-source.tar.gz) · [SHA-256](SHA256SUMS) · [PowerShell, SSH, backup and rollback](../../FINAL_PRIVATE_STAGING.md)

The runtime includes the compiled browser assets and the approved server and optional worker code. The service uses the host's existing Node and optional dependencies. Both archives were built twice and matched byte for byte on Node 24.22.3 and esbuild 0.28.2. The isolated extracted archive verified its source hash, blocked anonymous access to sessions, business data and admin reports, returned 404 for the public Gateway path, and passed the local SQLite health, backup, restore and rollback procedure. No live environment was accessed.

Rebuild by running `bash deploy/shadverse/product/release-template/pack-runtime.sh 09a40afdb99b55909efeecae1177dab1acf8d531 /absolute/new-directory /absolute/node_modules` from a trusted checkout containing the packaging script with esbuild 0.28.2 already installed. Verify both hashes with `sha256sum -c SHA256SUMS`. The runtime excludes user state, secrets, local settings, Git metadata, node_modules and review media. Its trusted integrity reference is the SHA-256 pinned in the committed handoff.

The seven targeted release, tenant isolation and Gateway admission regression cases passed locally. The operator has the exact checks to verify the existing HTTPS ingress and encrypted storage on the staging server before switching source.
