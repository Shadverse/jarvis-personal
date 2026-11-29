# Private staging operator runbook

**Approval gate.** The Creator reported that GC-01 is already running privately at `https://jarvis.shadverse.ir`. This document includes the original clean-install procedure. Use the functional recovery handoff for the existing service on port 3405. An update or removal of IP restrictions requires separate deployment approval. [Functional recovery](FUNCTIONAL_RECOVERY.md)

## Prerequisites and isolation

- Use a separate Linux systemd service and a dedicated non-root UID/group. Use private staging source, state and backup directories on protected storage. State uses mode `0700`, env and secret files `0600`, and a `0077` umask. Assign a vacant IPv4 loopback port in the operator's existing plan. Keep a separate disposable OpenClaw agent, state directory, credential and loopback port. Start with no provider, device, vision or external-connector profile.
- Product build needs Git, Bash, GNU tar, gzip, sha256sum, Node `>=24.16.0 <25 || >=26.1.0` with `node:sqlite`, pnpm `12.15.0` and esbuild `0.28.2` for the host architecture. The built product uses Node's standard library at runtime. Use the pinned full checkout and an approved dependency cache for the build. Chromium is needed for the browser regression, not the server.
- Reserve **2 vCPU, 2 GiB RAM and 2 GiB free encrypted storage** for a small, synthetic product-only test as an initial budget, with additional space for the checkout, dependency cache, retained recordings and at least two database copies. These are planning estimates. Optional workers and OpenClaw/model hosting require separate capacity measurements. Do not co-locate an unmeasured inference workload with production.
- Optional document conversion requires the reviewed Python environment in [DOCUMENT_PROCESSING.md](DOCUMENT_PROCESSING.md). The optional audio validator needs Python 3 on Linux, `libseccomp.so.2` and `libopus.so.0`, and the exact absolute Python interpreter in `JARVIS_MEETING_AUDIO_PYTHON`. Keep optional features disabled if the compatibility or license review fails.

## Build and verify the exact candidate

Use an authorized checkout of `feature/shadverse-product-recovery` and the full hash delivered for GC-01. Use a new absolute output directory.

```bash
umask 077
COMMIT='<approved full Git hash>'
BUNDLE='/private/jarvis-gc01-bundle'
CHECKOUT=$(pwd -P)
test "$(git rev-parse HEAD)" = "$COMMIT"
node --version
node -e 'new (require("node:sqlite").DatabaseSync)(":memory:").close()'
pnpm --version
pnpm install --frozen-lockfile --offline
bash deploy/shadverse/product/release-template/pack.sh "$COMMIT" "$BUNDLE"
(cd "$BUNDLE" && sha256sum -c SHA256SUMS && tar -xzf jarvis-source.tar.gz)
test "$(cat "$BUNDLE/SOURCE_COMMIT")" = "$COMMIT"
ln -s "$CHECKOUT/node_modules" "$BUNDLE/jarvis/node_modules"
JARVIS_SOURCE_COMMIT="$COMMIT" node "$BUNDLE/jarvis/deploy/shadverse/product/build.mjs"
unlink "$BUNDLE/jarvis/node_modules"
```

Trust the separately supplied remote commit and owner-controlled build, and use the checksum for archive integrity. Final Ed25519 signing and schema activation require separate authorization. Place the built candidate at the new staging-only source location, keep it read-only to the service, and record the full commit and archive digest.

## Start from protected local access after staging approval

1. Have the account owner inspect the already prepared virtual host and its intended target without printing credentials. Confirm exact external Host preservation, HTTPS, SSE without buffering, appropriate upload limits and no path to OpenClaw from the public proxy. Review upstream error and access logs for redaction. For a fresh installation, leave the pre-install HTTP response intact until the Creator separately authorizes opening the private route.
2. Prepare a staging-only copy of `release-template/creator.service.example` and `creator.env.example` under a new service name such as `jarvis-gc01.service` and env path `/etc/shadverse/jarvis-gc01.env`. Set `User`, `Group`, `WorkingDirectory`, `ExecStart`, `EnvironmentFile` and `StateDirectory` to the new locations. Point `ExecStart` at the verified Node binary and built candidate's `server.mjs`. Use a new `JARVIS_STATE` matching that unit's state directory, `JARVIS_ORIGIN=https://jarvis.shadverse.ir`, a verified unused `PORT`, and the staging-only Creator account name. Never reuse a production state directory, startup unit, token, TLS key or provider grant. Separately authorize and provision customer isolation if it is to be tested. [Customer runtime](CUSTOMER_RUNTIME.md)
3. In a private shell as the staging service account, set the same environment as the service and provision one Persian Gate login. Create member invitation codes only for authorized synthetic acceptance, deliver them privately and keep them out of shared logs.

```bash
PRODUCT='/private/jarvis-gc01/deploy/shadverse/product'
set -a
. /etc/shadverse/jarvis-gc01.env
set +a
read -rsp 'New staging password: ' jarvis_stage_password
printf '\n'
printf '%s' "$jarvis_stage_password" | node "$PRODUCT/manage.mjs" creator stagecreator
unset jarvis_stage_password
node "$PRODUCT/release.mjs" health "$JARVIS_STATE"
```

4. Before setting a Gateway token, set `JARVIS_MODEL_POLICY_FILE` to an owner-only absolute file containing `{"dailyTokens":100000,"dailySpendMicros":0,"catalog":{"models":[]},"routes":[]}`. The unmanaged Creator bridge is closed by default, including on loopback. The test-only opt-in is for synthetic Gateway fixtures and must remain unset on staging. For F01 use the closed managed policy on the staging hostname. With separate authorization for the Gateway, set `JARVIS_GATEWAY_CREATOR=stagecreator`, `JARVIS_GATEWAY_PORT` to its verified IPv4 loopback port and `JARVIS_GATEWAY_TOKEN_FILE` to its staging-only 0600 file. Inspect the effective configuration and run the no-inference probe as the service user. A pass means endpoint readiness only. No provider use until its account, regional availability, license, retention, no-charge route and no-fallback policy are approved. [Phase A preflight](PHASE_04_STAGING.md) · [Provider decisions](PERSIAN_READINESS.md)

```bash
node "$PRODUCT/manage.mjs" check-gateway
```

5. Once staging startup is separately approved, start only the isolated unit. Check it is bound to the planned loopback port and inspect the Guide with an exact Host header from the server. Check the domain still returns its agreed response until the approved private route is opened. The shared Nginx and production services require no lifecycle command from this package. Use the authorized private network or equivalent existing allowlist for browser access, with Persian Gate as the sole app login. Do not expose OpenResponses, OpenClaw Control UI or a Gateway port to visitors.

```bash
sudo systemctl start jarvis-gc01.service
systemctl is-active jarvis-gc01.service
ss -ltn "( sport = :${PORT} )"
curl --noproxy '*' -fsS -H 'Host: jarvis.shadverse.ir' "http://127.0.0.1:${PORT}/api/guide"
```

## Desktop and mobile acceptance

- Check HTTPS and the exact build commit at `/guide`. Guest discovery and both languages must work without a session. Test narrow mobile, keyboard focus, screen reader labels, RTL and English. Try opens one Persian Gate flow and resumes the tutorial with the correct access. Subscribe and provider-dependent areas retain their restrictions.
- Use separate synthetic Creator and member accounts and, if separately provisioned, two isolated customer accounts. Verify scoped project/task/document/meeting data, Free/Pro/Ultra constraints, Creator-only skill inventory, and credential-free browser traffic.
- Run the approved Persian and meeting steps separately on physical mobile and desktop devices. Check SSE streaming through the private route, cancellation, permission denial and cleanup. Record approved no-cost usage separately from fixture runs. [Acceptance queue](../../../LIVE_ACCEPTANCE_QUEUE.md)

## Backup, recovery and rollback

Record the previous staging source hash, build, schema and isolated unit identity. Use new owner-only destinations on protected storage. Never repoint a production service or overwrite a live state directory. Back up OpenClaw/configuration separately under the owner's credential custody procedure.

```bash
node "$PRODUCT/release.mjs" backup "$JARVIS_STATE" /private/jarvis-staging-pristine
node "$PRODUCT/release.mjs" restore /private/jarvis-staging-pristine /private/jarvis-staging-restore-check
node "$PRODUCT/release.mjs" health /private/jarvis-staging-restore-check
node "$PRODUCT/release.mjs" rollback /private/jarvis-staging-pristine /private/jarvis-staging-rollback '<recorded schema>'
node "$PRODUCT/release.mjs" health /private/jarvis-staging-rollback
```

Confirm recovery on the new copy using synthetic records. Restored sessions and invitation codes are invalidated. Active captures are interrupted and queued Studio jobs are canceled. After separate rollback approval, stop only the private staging unit and return it to the prior verified code and compatible recovered state, or leave the domain at the approved 404. [Release Center](RELEASE_CENTER.md)
