# Creator-only Nabeghe economy chat

This release upgrades deployed source `b1ae45c00ef66c556be6b587369f2db4a97e1438`. It reuses the reported successful Nabeghe web smoke as the Creator account binding. It uses no catalog call, new smoke inference, tariff attestation or receipt requirement. The existing main text composer, paid confirmation, history, opt-in memory and emergency stop remain in use. Customer paid access stays closed.

## Install and activate

Verify the SHA-256 from the release manifest. From the extracted bundle on the authorized Ubuntu host:

```bash
sudo bash ./install.sh "$PWD" --creator-local-chat
```

The installer requires the exact deployed baseline and leaves the new route closed. If the verified-billing mode is already armed, move its `nabeghe-chat.json` out of `JARVIS_STATE` before installing. Preserve the SQLite ledger. The installer backs up SQLite, swaps only dedicated JARVIS code, restarts the existing Creator service and verifies the exact source via private ingress. If that check fails it restores the prior code.

Rotate the dedicated experiment key in Nabeghe. Preserve unrelated provider credentials. Choose two whole-IRR **local allocations**. The first is for past experiment use. Enter known previous charges conservatively rounded up or explicitly set aside a reserve when they are unknown. The second is what JARVIS deducts locally for **every attempted dispatch**, including an error, interruption or timeout. These values are accounting choices. They are never presented as actual charges. For example, 10,000 IRR reserved for prior usage and 5,000 IRR per dispatch permit at most 18 new attempts if there are no other recorded holds or charges. The existing ledger's known earlier debits and unresolved holds continue to count.

```bash
read -r -p 'Prior local allocation (IRR): ' prior &&
read -r -p 'Local allocation per dispatch (IRR): ' each &&
sudo python3 ./configure.py "$prior" "$each" &&
sudo systemctl restart jarvis-gc01.service &&
sudo systemctl is-active --quiet jarvis-gc01.service
```

Paste the rotated key only in the hidden terminal prompt. The helper keeps it in a separate service-owned, mode-0600 file in the existing private state. No key is placed in Git, JSON, shell arguments or console output. Configuration and restart make no provider request. Installation and activation require the existing managed Creator service and the same authenticated Creator who ran the smoke.

In JARVIS main chat, open **انتخاب مسیر مدل → دستی → nabeghe/cheap**, then approve the paid confirmation for each prompt. The OpenAI-compatible HTTPS request sends exactly one completion request directly from the JARVIS backend. JARVIS requests at most 100 output tokens, sends no tools and performs no automatic retries or fallback. Nabeghe controls which upstream model its alias selects and how much it debits. JARVIS records reported model and usage when supplied. Actual charges are shown as unknown. **100,000 IRR is a local allocation limit only. Nabeghe can debit a different amount, including more than the local limit.**

## Stop or roll back

Use **توقف اضطراری مصرف پولی** in model management to stop paid dispatch and cancel an active request locally. It cannot reverse a provider debit already in progress. The stop and local deductions persist across restarts. Guardian inference pause remains available.

For a code rollback, set `state` to the private state path printed by the installer, `previous` to the printed previous code directory, and `live` to the same path without the `.previous-…` suffix. Keep the current database, paid ledger, history and memory. Revoke the experimental key in Nabeghe if retiring it.

```bash
sudo rm -f -- "$state/nabeghe-chat-local.json" "$state/nabeghe-chat-local.key" &&
sudo systemctl stop jarvis-gc01.service &&
sudo mv -T -- "$live" "$live.local-chat-disabled" &&
sudo mv -T -- "$previous" "$live" &&
sudo systemctl start jarvis-gc01.service &&
sudo systemctl is-active --quiet jarvis-gc01.service
```

Keep the boot-time local configuration closed until deliberate activation. Use an older SQLite snapshot only for data recovery, with the route disarmed, because it may predate local deductions or receipt holds.
