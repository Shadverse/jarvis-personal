# Creator Nabeghe live chat

The reported live smoke at `bc6557cbd40985ac4c7889a16ebb12c421c14140` returned HTTP 200, model `qwen/qwen3.7-flash` and 34 tokens in Persian. That identifies the candidate model. It does not disclose its tariff, the previous debit or the response's `_nabeghe` schema. The web smoke saved normalized evidence, not the raw body. The earlier direct smoke and any other experimental charges also count toward the single **100,000 IRR** ceiling.

This release adds one manually selected paid model to the main text composer of the original Creator and model administrator. The initial setting is closed. Customer routes and defaults stay unchanged. The JARVIS server makes one non-streamed HTTPS Chat Completions request, with no tools, automatic retry or fallback and a maximum of 100 requested output tokens. The existing production model policy remains unchanged. The last four ordinary paid turns in the same owner, project and thread provide context. Earlier turns remain readable in the product. An explicitly approved private-memory turn uses the existing consent checks and is excluded from subsequent automatic replay. The model receives the submitted content over HTTPS. Review the provider's handling of private text before use.

## Install while closed

Verify the outer archive SHA-256 using the release manifest. From its extracted directory, run `sudo bash ./install.sh "$PWD" --creator-chat`. It requires the exact deployed smoke revision, both experiments disarmed, the existing service and protected state. It backs up SQLite, swaps only JARVIS code, restarts that service and verifies the exact revision through local ingress. It restores the prior code if a deployment check fails. It leaves OpenClaw, Nginx, authentication and the ordinary model policy in place.

## Obtain billing evidence without sending a completion

1. Recover the previous successful web response containing `_nabeghe` from an existing retained response or obtain the same-request evidence from Nabeghe. Match it to the request ID stored under **Creator Administration → Model and usage → One-shot Nabeghe test**, and verify the actual IRR ledger debit in Nabeghe's billing records. Include the earlier direct smoke and any other charges when calculating the cumulative prior total. A token count or a reconstructed JSON body cannot establish the debit.
2. On the authorized host, use the existing private key file with the catalog-only command below. Verify that Nabeghe bills the exact selected model, that the selected key or isolated wallet enforces a cumulative debit cutoff no higher than the remaining IRR including all credits or overdraft, and that auto-recharge, internal retries and model fallback are disabled. Keep other routes and clients off this key and balance. A request-count quota or a tariff observation alone does not impose this monetary cutoff. If the existing key is shared, use a dedicated, provider-capped key before activation. [Nabeghe API documentation](https://nabegheapi.ir/api-docs)

   ```bash
   sudo -u "$service_user" -- sh -c 'exec "$1" "$2/nabeghe-catalog.mjs" qwen/qwen3.7-flash < "$3"' \
     sh "$node" "$live" "$key_file"
   ```

3. Confirm that the real receipt uses an actual IRR debit, an upstream fixed model identifier and a unique request identifier inside `_nabeghe`. Find each exact field path. The current adapter supports nested fields and decimal IRR to six places. The public documentation does not identify this chat receipt contract. Leave the feature closed if the provider cannot supply those fields or if the receipt cannot be matched to the saved smoke. Obtain a real receipt without repeating paid inference.

## Activate after evidence is available

On the authorized server use the existing private locations. For the commands below, set `state` to the absolute `JARVIS_STATE` directory and `live` to the app directory printed by the installer, excluding its `.previous-…` suffix. Keep the existing key in its owner-only regular file, outside the code and Git, and give the service account read access through its existing secret custody. Do not copy the Gateway token or put the key itself in the JSON file. Save the archived provider response separately as a service-owned, mode-0600 file. No part of it is published.

```bash
unit=jarvis-gc01.service
service_user=$(systemctl show "$unit" -p User --value)
pid=$(systemctl show "$unit" -p MainPID --value)
node=$(sudo readlink -e "/proc/$pid/exe")
```

Write `$state/nabeghe-chat.json` as a mode-0600 file owned by the service user. The example below is deliberately inactive. Substitute reviewed values from the authenticated catalog, the actual receipt and the provider account. A field path is relative to the `_nabeghe` object. Use Unix epoch milliseconds for `expiresAt`, no more than 24 hours ahead. Set the four confirmations to true only after verification, and enter the remaining **provider-enforced cap**, not the original budget.

```json
{
  "model": "qwen/qwen3.7-flash",
  "keyFile": "/absolute/private/path/to/provider.key",
  "previousReceiptFile": "/absolute/private/path/to/actual-web-smoke-response.json",
  "pricing_rial_per_mtok": null,
  "receiptFields": { "requestId": "", "model": "", "chargeRial": "" },
  "allPreviousChargesRial": null,
  "providerHardCapRial": null,
  "providerEnforcesCumulativeHardCap": false,
  "dedicatedCredential": false,
  "autoRechargeDisabled": false,
  "providerPinnedModelNoFallbackOrRetry": false,
  "expiresAt": 0
}
```

Run the following. The preflight matches the archived receipt to the private SQLite smoke record and compares the exact configured tariff with the authenticated catalog. It sends a catalog GET only.

```bash
sudo -u "$service_user" -- "$node" "$live/nabeghe-chat.mjs" "$state/nabeghe-chat.json" &&
sudo systemctl restart "$unit" &&
sudo systemctl is-active --quiet "$unit"
```

Sign in as the same Creator who ran the smoke. In main chat, open **انتخاب مسیر مدل → دستی**, select the reviewed model, and confirm the paid prompt when ready. Each admitted request reserves all remaining capped funds atomically. A matching receipt frees the unused portion. Missing or duplicate receipts, an unexpected model, an overrun or uncertain delivery retain the hold and cut off the route. An unavailable or changed tariff blocks dispatch. The first activation locks the key identity, historical receipt, prior total, provider cap and owner to the persistent ledger. There is no replenishment or automated recovery of an uncertain hold. The model-and-usage view shows the actual charge when established and the state of the most recent attempt.

## Stop and rollback

Use **توقف اضطراری مصرف پولی** in model management or pause inference in Guardian. To disarm on disk, remove the activation file, preserving the key and private receipt in existing custody. For code rollback, set `previous` to the installer-printed directory and run:

```bash
sudo rm -f -- "$state/nabeghe-chat.json" &&
sudo systemctl stop "$unit" &&
sudo mv -T -- "$live" "$live.chat-disabled" &&
sudo mv -T -- "$previous" "$live" &&
sudo systemctl start "$unit" &&
sudo systemctl is-active --quiet "$unit"
```

Keep current SQLite state on code rollback, including the experimental ledger and real chat turns. Only restore the protected backup for data recovery after preserving current usage evidence, disarming the route and reconciling all debits against Nabeghe. An older backup may predate those charges.
