# Controlled live staging activation

The Creator authorized activation after the security, backup and rollback gates pass. In this environment there was no authorized SSH configuration or agent. The workspace egress proxy rejected the staging HTTPS tunnel before TLS and rejected direct catalog endpoint checks. The local build and tests therefore give no evidence of the live hostname, build hash, perimeter, accounts, provider credentials or actual speech. Keep this activation in staging.

## Cloud admission

Run discovery from the authorized operator workstation or isolated OpenClaw host. The fixed URLs receive unauthenticated GET requests. No prompts, credentials, inference calls or automatic updates to the route policy occur. The public schemas are documented independently of account access. [OpenRouter public API](https://openrouter.ai/docs/api/api-reference/models/get-models) · [Vercel public model list](https://ai-gateway.vercel.sh/v1/models)

```bash
umask 077
PRODUCT=/absolute/path/to/deploy/shadverse/product
node "$PRODUCT/gateway-catalog.mjs" > gateway-inventory.json
# After identifying exact model keys, pass just those keys for the policy snapshot.
# This avoids storing the entire public inventory in the size-limited managed policy.
node "$PRODUCT/gateway-catalog.mjs" "$REVIEWED_OPENCLAW_MODEL_KEY" > selected-catalog.json
openclaw models list --agent main --json > openclaw-inventory.json
```

Set the example path and select an exact key from the real response first. Run the OpenClaw command only in the isolated authorized profile. Treat each source marked `unavailable` as missing evidence. Keep output in operator custody. Put `openclaw-inventory.json` under `catalog` and `selected-catalog.json` under `cloudCatalog` in the existing owner-only, 0600 policy. Review each change and reload via the established staging service procedure. Pricing evidence expires after 24 hours and does not extend the account review. A failed refresh grants no route. Use the existing model admin view to distinguish the catalog price, OpenClaw availability and admission. The metadata loader blocks pricing that is missing, nonzero, ambiguous or expired. A listed zero price still requires an exact model, attested enforced zero cost, approved commercial scope/data handling, and daily request limit. The approved cloud scope is plain text only. Existing separately reviewed vision and voice paths retain their own gates.

| Gateway | Decision and evidence required |
| --- | --- |
| OpenRouter | Prioritize a single named `:free` text model. Published base limits are 20 RPM and 50 RPD, subject to the account and upstream availability. Check the account quota using the existing authorized account, the actual model's acceptable-use and geographic restrictions, commercial model permissions, and the selected endpoint's retention. OpenRouter's published pricing and terms describe different free access and credit purchase paths. Require positive evidence of no deposit/billing for the actual account. Explicitly pin a reviewed upstream and disable upstream, model and OpenClaw fallbacks. Verify the effective OpenRouter Chat Completions provider payload, including a zero price ceiling, before activation. Keep `openrouter/free` and auto selectors out of policy. [Pricing](https://openrouter.ai/pricing) · [Limits](https://openrouter.ai/docs/api_reference/limits) · [Provider controls](https://openrouter.ai/docs/guides/routing/provider-selection) · [Terms](https://openrouter.ai/terms) |
| Vercel AI Gateway | The monthly allowance advertised by Vercel is a credit against eligible metered use and can be subject to account and model conditions. A model with nonzero token prices is ineligible here, even with credits. For a zero-listed model, confirm the exact promotion duration, no payment or auto top-up, locked provider/model and no paid spillover as actually enforced for the deployed OpenClaw transport. Verify the account jurisdiction, upstream region, retention and no-training policies, and exact legal scope. Vercel's published AI Product Terms describe personal/internal-business use and incorporate upstream terms. Commercial customer use needs separate confirmation. No eligibility, promotion, authentication or payment was verified for this account. [Pricing](https://vercel.com/docs/ai-gateway/pricing) · [Provider options](https://vercel.com/docs/ai-gateway/models-and-providers/provider-options) · [AI Product Terms](https://vercel.com/legal/ai-product-terms) · [Data controls](https://vercel.com/changelog/zero-data-retention-no-prompt-training-on-ai-gateway) |
| Alternatives | Groq may qualify under its model-specific free cap and agreement if the actual account geography, terms, data handling and Persian quality can be demonstrated. Gemini's official supported-region list excludes Iran. Keep optional Sign in with ChatGPT under the existing isolated OpenClaw personal account. Eligibility, quotas and permitted use must be confirmed. ChatGPT subscription and API billing are separate. [Groq limits](https://console.groq.com/docs/rate-limits) · [Groq agreement](https://console.groq.com/docs/legal/services-agreement) · [Gemini regions](https://ai.google.dev/gemini-api/docs/available-regions) · [OpenAI billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) |

Add `review.commercialUse: true` and `review.enforcedZeroCost: true` only after the corresponding evidence. The account must have no chargeable fallback or automatic payment. Disable tools, agent fallbacks, inline model switching, BYOK and dispatch paths that do not apply the same boundary. Record the effective agent config and provider-side controls privately. Never paste secrets. On provider quota the product reports a distinct exhaustion state, retains the draft/transcript and does not retry automatically. Ambiguous attempts keep their budget reservation. Preserve the existing account and tenant isolation. [Model policy](MODEL_POLICY.md) · [OpenClaw OpenRouter](../../../docs/providers/openrouter.md) · [OpenClaw Vercel](../../../docs/providers/vercel-ai-gateway.md)

## 1. Audit from the authorized workstation

Set `SSH_TARGET` to the existing operator profile with a previously verified host key. If the staging service has a different name, substitute its verified name below before running service commands.

```bash
: "${SSH_TARGET:?Set the existing authorized SSH account or host alias}"
HOST=jarvis.shadverse.ir
curl --max-time 15 -fsS "https://$HOST/api/guide" | jq '{ sourceCommit, guideVersion }'
for path in /api/session /api/admin/reports /v1/responses; do
  curl --max-time 15 -sS -o /dev/null -w "%{http_code} $path\n" "https://$HOST$path"
done
ssh -o StrictHostKeyChecking=yes "$SSH_TARGET"
```

On the authorized network exact Host and valid TLS are required. Session and reports require login and should respond 401 anonymously. The product virtual host must deny the Gateway path, even after application login. Repeat only the Guide check from an unauthorized network. Reachability there means private ingress is still open. No unauthenticated access to private application data is established by a public Guide response alone.

## 2. Inspect and rehearse on the staging host

Use the actual values learned from protected mode files and the existing staging unit. Do not print environment files, credentials, session values or the merged Nginx config in shared transcripts.

```bash
set -euo pipefail
umask 077
UNIT=jarvis-gc01.service
sudo systemctl show "$UNIT" -p User -p Group -p FragmentPath -p WorkingDirectory -p ExecStart -p MemoryMax -p CPUQuotaPerSecUSec
sudo ss -lntp
sudo nginx -t
: "${STATE:?Export the exact JARVIS_STATE from the reviewed staging service}"
: "${OLD_PRODUCT:?Export the exact active product code directory}"
: "${BACKUP_ROOT:?Export a protected, encrypted, service-owned backup directory}"
SERVICE_USER=$(sudo systemctl show "$UNIT" -p User --value)
test -n "$SERVICE_USER"
test "$SERVICE_USER" != root
findmnt -T "$STATE" -o SOURCE,TARGET,FSTYPE
findmnt -T "$BACKUP_ROOT" -o SOURCE,TARGET,FSTYPE
lsblk -o NAME,TYPE,FSTYPE,MOUNTPOINTS
sudo -u "$SERVICE_USER" stat -c '%a %U %n' "$STATE" "$BACKUP_ROOT"
SESSION_TAG=$(date -u +%Y%m%dT%H%M%SZ)
BACKUP="$BACKUP_ROOT/$SESSION_TAG-pristine"
RESTORE="$BACKUP_ROOT/$SESSION_TAG-restore-check"
ROLLBACK_CHECK="$BACKUP_ROOT/$SESSION_TAG-rollback-check"
SCHEMA=$(sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" health "$STATE" | jq -er '.schema')
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" backup "$STATE" "$BACKUP"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" restore "$BACKUP" "$RESTORE"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" health "$RESTORE"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" rollback "$BACKUP" "$ROLLBACK_CHECK" "$SCHEMA"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" health "$ROLLBACK_CHECK"
```

Confirm encryption from actual volume and key custody records. A mount type alone cannot attest cloud-managed encryption. Verify tenant identities, Unix directory ownership/socket ACLs, no public Gateway bind, independent state and no access to other tenants' secrets. Confirm the existing service limits and baseline of unrelated applications. If the perimeter is open, apply the existing reviewed private-access include to the dedicated JARVIS vhost only. Use approved device/VPN egress that works from authorized mobile Wi-Fi and cellular. Keep TLS and Persian Gate as the sole interactive product sign-in. Keep a protected copy of the current dedicated site file. After the targeted edit, run `sudo nginx -t && sudo systemctl reload nginx`. Verify both allowed and denied clients before proceeding. Use the [live ingress and tenant checklist](../../../F06_LIVE_SECURITY_GATE.md), including real authentication, invalid source/session checks and controlled rate-limit verification with a disposable account.

## 3. Build, cut over and roll back

On an authorized build workstation, run the exact [pack, hash, extraction and offline build commands](PRIVATE_STAGING.md#build-and-verify-the-exact-candidate) with the delivered remote commit. Copy the verified built source to a new staging-only directory. Keep that directory read-only to the service identity. Keep provider routes closed during the build acceptance. On an isolated approved staging listener use the restored copy, not the active state. Verify sign-in, restart persistence, reports and rollback using a synthetic account. Changes to the existing unit or its private ingress settings are conditional on passing these gates.

With the candidate already verified on a restored copy, schedule a migration window and preserve the prior reviewed unit drop-ins, env and code under operator custody. The following scoped override changes only the source path. Set `NEW_PRODUCT` to the verified absolute product directory (without spaces). Confirm the approved Node binary from the active unit before using the example. Keep the existing state, listeners and approved private vhost.

```bash
: "${NEW_PRODUCT:?Export the verified candidate product directory}"
test -f "$NEW_PRODUCT/dist/guide-version.json"
: "${COMMIT:?Export the exact remotely verified Git commit}"
test "$(jq -er .sourceCommit "$NEW_PRODUCT/dist/guide-version.json")" = "$COMMIT"
[[ "$NEW_PRODUCT" =~ ^/[[:alnum:]_./-]+$ ]]
NODE_BIN=/usr/bin/node
DROPIN="/etc/systemd/system/$UNIT.d/81-jarvis-activation.conf"
sudo test ! -e "$DROPIN"
sudo install -d -m 0755 "/etc/systemd/system/$UNIT.d"
printf '[Service]\nExecStart=\nExecStart=%s %s/server.mjs\n' "$NODE_BIN" "$NEW_PRODUCT" | sudo tee "$DROPIN" >/dev/null
sudo systemctl daemon-reload
sudo systemd-analyze verify "$UNIT"
FINAL_BACKUP="$BACKUP_ROOT/$SESSION_TAG-cutover"
sudo systemctl stop "$UNIT"
if ! sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" backup "$STATE" "$FINAL_BACKUP"; then
  sudo rm -- "$DROPIN"
  sudo systemctl daemon-reload
  sudo systemctl start "$UNIT"
  exit 1
fi
sudo systemctl start "$UNIT"
sudo systemctl is-active "$UNIT"
```

Before reopening any provider route, use the authorized workstation to verify `/api/guide` matches the candidate, HTTPS and private perimeter still pass, and unrelated services remain unchanged. If the deployment fails before starting the candidate, remove only the new override, reload systemd and start the previous service against untouched state. If the candidate has run, recover a fresh compatible copy while preserving the failed state. With the same shell variables from above, use the following scoped rollback. The rollback uses a final environment file for just this service. Check effective runtime state and systemd write permissions before restart. Backups and recovered state must remain on the same verified protected volume within the service's permitted state parent.

```bash
sudo systemctl stop "$UNIT"
ROLLBACK_STATE="$BACKUP_ROOT/$SESSION_TAG-rollback-live"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" rollback "$FINAL_BACKUP" "$ROLLBACK_STATE" "$SCHEMA"
sudo -u "$SERVICE_USER" node "$OLD_PRODUCT/release.mjs" health "$ROLLBACK_STATE"
[[ "$ROLLBACK_STATE" =~ ^/[[:alnum:]_./-]+$ ]]
RECOVERY_ENV="/etc/systemd/system/$UNIT.d/jarvis-recovered-state.env"
RECOVERY_OVERRIDE="/etc/systemd/system/$UNIT.d/99-jarvis-recovered-state.conf"
sudo test ! -e "$RECOVERY_ENV"
sudo test ! -e "$RECOVERY_OVERRIDE"
sudo install -m 0600 /dev/null "$RECOVERY_ENV"
printf 'JARVIS_STATE=%s\n' "$ROLLBACK_STATE" | sudo tee "$RECOVERY_ENV" >/dev/null
printf '[Service]\nEnvironmentFile=%s\nReadWritePaths=%s\n' "$RECOVERY_ENV" "$ROLLBACK_STATE" |
  sudo tee "$RECOVERY_OVERRIDE" >/dev/null
sudo rm -- "$DROPIN"
sudo systemctl daemon-reload
sudo systemd-analyze verify "$UNIT"
sudo systemctl start "$UNIT"
sudo systemctl is-active "$UNIT"
```

Confirm the named recovery drop-in sorts after all existing unit environment file directives so the isolated recovered state wins. Restore and rollback invalidate sessions and outstanding recovery/activation codes. Preview data written after cutover stays in the retained failed state. If the dedicated site was changed and it must be reverted, restore only the last approved private configuration, validate Nginx and reload. Verify the previous exact hash and HTTPS after restoration.

## 4. Record acceptance

- In the existing isolated service environment, run `node "$NEW_PRODUCT/manage.mjs" check-gateway`. Require `ready_for_live_review`, which proves the no-inference Gateway preflight only. Leave payment, auto top-up and unknown/paid fallbacks closed. Keep the model policy file owner-only.
- With a verified route only, ask one synthetic Persian question and follow-up, confirm streamed text, model receipt, token counts, externally measured charge of zero and persistence after sign-out/restart. Use an explicitly authorized synthetic note/project to test context isolation. Try Codex prompt preparation. Check quota handling only through an existing safe limit or its deterministic fixture.
- On physical iPhone Safari, check microphone permission, Persian speech recognition/synthesis availability, foreground continuous mode, interruption, cleanup and text fallback. Repeat on authorized Wi-Fi and mobile data. Record actual browser/OS and gaps.
- On the Creator dashboard verify model state, measured receipt and latency, daily report/CSV and audit. Verify member access is denied. Cross-check real accounting with the authorized provider dashboard and keep synthetic data out of live evidence. Financial settlement remains inactive.
