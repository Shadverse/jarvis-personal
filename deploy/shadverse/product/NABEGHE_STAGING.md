# Nabeghe private staging

The approved UI is the baseline at `a8b58dbe2e784c9a54193ca745a30d4233e1813b`. The release uses the existing private JARVIS service, encrypted state and loopback Gateway. It embeds neither the OpenClaw configuration nor any credential. The build starts with paid admission closed; no positive budget, prices or live verification are shipped.

## Paid-route admission

The provider endpoint is `https://nabegheapi.ir/v1`. The exact OpenClaw key is `nabeghe/openai/gpt-4o-mini`. JARVIS sends one explicit override through `openclaw:jarvis-paid` and keeps its upstream continuity separate from the free assistant. The existing provider credential stays in OpenClaw. The dedicated agent and its applicable controls must be established and reviewed on authorized staging. The existing free agent must also have an effective no-paid-fallback policy.

Record the endpoint and an SHA-256 fingerprint of non-secret evidence for the effective runtime under `review.providerBaseUrl` and `review.runtimeFingerprint` in the existing owner-only policy. Use the existing catalog and normal eligibility, account, retention, quota and tool review fields. A paid route uses `cost: "paid"`, `authentication: "api-key"`, the exact discovered key and text limits, and these additional fields:

| Field | Required evidence |
| --- | --- |
| `pricing.currency` | IRR. Verify the actual billing currency and tariff. |
| `pricing.inputRialsPerMillion`, `pricing.outputRialsPerMillion` | Exact positive integer tariffs in rials per million. Verify any cached, reasoning, rounding or other billable categories are fully covered by these rates. |
| `pricing.expires`, `review.expires` | UTC epoch milliseconds. Both reviews must be current and expire within seven days of admission to the application configuration. |
| `verification.uniformTokenRates` | The metered input/output counters and the two tariffs completely account for billable usage. |
| `verification.completeUsageMetering` | The real Gateway produces complete, usable terminal Responses usage for this route. Verify streamed and JSON behavior, and compare previously authorized receipts with provider billing where accessible. |
| `verification.singleBoundedBillableCall` | The effective runtime makes at most one bounded billable call per admitted request. Verify no model/tool loops, paid compaction, reruns, transport retries or implicit model changes. Verify input and hard output bounds. |
| `verification.gatewayFallbacksDisabled`, `review.effectiveToolPolicy` | Verify effective fallback and deny-all tool policy at the dedicated agent and actual provider route. A client tool-choice flag alone cannot establish this. |

Do not attest based on a successful answer alone. The product checks the reviewed metadata and local reservation transaction. The staging operator must verify the effective OpenClaw behavior and provider pricing. If the deployed Gateway cannot guarantee the single bounded billable call and complete metering, leave the route closed. When the verified runtime, price or evidence expires or changes, stop paid use and load the revised review before seeking fresh budget approval. The package does not install or alter OpenClaw.

After independent verification, the authenticated Creator uses **Administration → Models** to approve four positive limits, global daily and monthly plus account daily and monthly. Budget approval requires a recent login and binds to the exact pricing terms, runtime fingerprint and token bounds. Only a manual text selection can use the approved route. The UI confirms each paid send. The API requires a UUIDv4 retained across transport retries for the same logical request. Paid voice, member runtimes, fallback and automatic retry remain closed.

Limits are UTC and assigned by reservation start time. The application reserves the full reviewed input context plus output limit in a single SQLite transaction. The ledger records the applied tariffs and reconciles reported tokens in integer micro-rials. The dashboard shows measured-token cost in rials and toman, separate from outstanding holds and provider invoices. Missing or contradictory usage, overrun, ambiguous HTTP failures and a process loss with a pending reservation hold the route. They never recycle funds automatically. Emergency stop disables future paid dispatch and cancels the local in-flight request where possible. A request already accepted upstream may still be billed. Retain the ledger and provider records for operator reconciliation. This version has no control for clearing an unresolved financial hold.

## Package and installation

Use the exact runtime digest and source commit in the package handoff. From a trusted authorized workstation download the runtime using the pinned link. On Windows validate it with `Get-FileHash .\jarvis-runtime.tar.gz -Algorithm SHA256`. Use the existing verified SSH host key and staging login to transfer the archive to a private inbox. Read the [existing installation preflight](FINAL_PRIVATE_STAGING.md#existing-ubuntu-staging-service) for unit identity, runtime compatibility, encrypted storage, ingress and backup directory checks.

Set the following from the verified staging service and handoff. Use a dedicated code directory with no state, secrets or mounted subdirectories. Keep configured paid admission closed during cutover. Use the existing dedicated staging unit, proxy and encrypted paths.

```bash
set -euo pipefail
umask 077
: "${UNIT:?staging systemd unit}" "${LIVE:?staging code directory}" "${NODE:?existing Node binary}"
: "${STATE:?existing encrypted JARVIS_STATE}" "${BACKUP_ROOT:?encrypted backup directory}"
: "${ARCHIVE:?absolute runtime archive path}" "${DIGEST:?runtime SHA256}" "${COMMIT:?source commit}"
SVC=$(sudo systemctl show "$UNIT" -p User --value)
test -n "$SVC" && test "$SVC" != root
printf '%s  %s\n' "$DIGEST" "$ARCHIVE" | sha256sum -c -
PREV="$LIVE.previous-${COMMIT:0:12}"
SNAP="$BACKUP_ROOT/jarvis-${COMMIT:0:12}-before"
REHEARSAL="$SNAP-rehearsal"
sudo test ! -e "$PREV"
sudo test ! -e "$SNAP"
sudo test ! -e "$REHEARSAL"
WORK=$(sudo mktemp -d "$(dirname "$LIVE")/.jarvis-release.XXXXXXXX")
sudo tar --no-same-owner -xzf "$ARCHIVE" -C "$WORK"
test "$(sudo "$NODE" -p 'require(process.argv[1]).sourceCommit' "$WORK/product/dist/guide-version.json")" = "$COMMIT"
SCHEMA=$(sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE" | "$NODE" -pe 'JSON.parse(require("node:fs").readFileSync(0)).schema')
sudo systemctl stop "$UNIT"
if ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" backup "$STATE" "$SNAP" ||
   ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" rollback "$SNAP" "$REHEARSAL" "$SCHEMA" ||
   ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$REHEARSAL"; then
  sudo systemctl start "$UNIT"
  exit 1
fi
if ! sudo mv -T -- "$LIVE" "$PREV"; then
  sudo systemctl start "$UNIT"
  exit 1
fi
if ! sudo mv -T -- "$WORK/product" "$LIVE"; then
  sudo mv -T -- "$PREV" "$LIVE"
  sudo systemctl start "$UNIT"
  exit 1
fi
sudo systemctl start "$UNIT"
sudo systemctl is-active --quiet "$UNIT"
sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE"
```

From the existing private ingress, check the exact commit at `/api/guide`, anonymous denial on `/api/session`, `/api/models` and `/api/admin/reports`, and denial of the public `/v1/responses` route. Sign in as Creator and verify the paid control is closed. Use synthetic records for conversation and memory checks. The package acceptance checks run without inference.

## Rollback

Use the same verified cutover variables. Keep paid dispatch closed. A code-only rollback retains conversations and the financial ledger on the same encrypted state because this release adds tables without changing the user schema. Hold invitations while checks run.

```bash
sudo test -d "$PREV"
sudo test ! -e "$LIVE.failed-${COMMIT:0:12}"
sudo systemctl stop "$UNIT"
sudo mv -T -- "$LIVE" "$LIVE.failed-${COMMIT:0:12}"
sudo mv -T -- "$PREV" "$LIVE"
sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE"
sudo systemctl start "$UNIT"
sudo systemctl is-active --quiet "$UNIT"
```

Verify the previous source via the private ingress. If the database itself needs recovery, use the existing encrypted snapshot recovery procedure, retain the failed live database including the ledger, and reconcile all post-backup paid attempts before considering reactivation. An older snapshot by itself cannot establish the current financial balance.
