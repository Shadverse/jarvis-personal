# Creator-only Nabeghe web smoke test

This is one manual test in **Creator Administration → Model management**, with the fixed Persian message and exact `nabeghe/cheap` alias. Normal chat continues to reject this alias. Customer runtimes and members cannot access the test.

The test uses the same Nabeghe provider credential already used by OpenClaw. It sends a single HTTPS POST from the JARVIS backend without the OpenClaw agent loop. JARVIS supplies no history, tools or alternate model and performs no redirects, retries or fallback. It asks for at most 100 output tokens. The alias's internal retries and upstream selection, the provider's compliance with the output limit, and its billing are outside JARVIS control. Where the product receives an over-limit completion count, the report marks the overrun. Require provider confirmation before running if upstream behavior must also be guaranteed. [Nabeghe API documentation](https://nabegheapi.ir/api-docs)

Before arming, check that the provider-enforced spendable amount for the experiment, including credits and any earlier experiment debit, is within the remaining portion of 100,000 IRR and that auto-recharge is off. Enter that remaining ceiling. This check is an operator attestation, not provider proof. JARVIS cannot enforce the monetary ceiling at Nabeghe, and the token limit cannot bind the debit. Keep the experiment unarmed if the provider-side ceiling cannot be established.

## Run on the authorized host after deployment approval

1. Download and verify the release bundle with the exact command in its handoff. Run `sudo bash install.sh "$PWD"` from the extracted bundle. It expects the existing `jarvis-gc01.service` at `/opt/jarvis-gc02`. It accepts the known deployed Nabeghe baseline or the closed economy revision. It swaps only product code, backs up SQLite into the existing protected state and verifies exact source via local product ingress. The installer leaves provider configuration, Nginx, model policy and other services alone. Installation does not arm a paid request.
2. In the extracted bundle directory, run the following in a terminal:

   ```bash
   read -r -p 'Remaining provider-enforced experiment ceiling in IRR: ' remaining
   sudo python3 ./arm.py "$remaining"
   ```

   If the existing raw Nabeghe credential is already in a private file owned and readable by the Creator service, pass its absolute path as the third command argument instead. With no file argument, the helper reads the same existing provider key through a hidden terminal prompt and makes a short-lived service-readable copy under `/run`. It does not read or change OpenClaw settings. The activation expires after ten minutes and requires no restart. Do not copy the OpenClaw Gateway token into this prompt.
3. Sign in freshly as Creator, open **مدیریت سازنده → مدل و مصرف**, review the fixed message and attested ceiling, then click **تأیید و ارسال یک درخواست پولی** and accept the confirmation. The durable SQLite singleton is consumed before dispatch. Refreshes, duplicate submissions, failed responses and restarts cannot reopen the test. Its reply is shown in this view and kept out of conversation history and memory.
4. Save the evidence shown on the same panel. It stores HTTP status, available usage counts, the response model, explicitly reported upstream model, provider request ID and charge header when available. The response model can be the alias. A missing charge or upstream identity remains unknown. Match provider transaction records using the request ID where possible. Then remove the authorization and optional temporary copy:

   ```bash
   sudo python3 ./arm.py --disarm
   ```

## Rollback

The installation script rolls back code if source or local readiness verification fails. A later rollback stops only the Creator unit, moves candidate code aside, restores the previous directory printed by the installer, and restarts the unit. Keep the current protected state and the consumed-test row in SQLite. An older backup can omit the attempt. If database recovery becomes necessary, preserve the current ledger and disarm the test before restore. [Existing state recovery procedure](NABEGHE_STAGING.md#rollback)
