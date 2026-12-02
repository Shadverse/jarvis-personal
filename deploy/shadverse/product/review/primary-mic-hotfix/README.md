# Creator primary microphone hotfix

The static hotfix builds `app.js` from `8bef8259890047779a1e8543a22c1312399caa94` for the live duplex base `ed635c067010533919c1b5633523f424ecb25e81`. The two-file archive SHA-256 is `71dd8e9efb4059eea72d47b6b30b82282cc0542dec655513e63d78bdd085c4f0`. The installed app asset SHA-256 is `251e591ae30bf6575847a25aaffa1d9f82c11f15ec5c1950365158b1c8473239`.

Eleven tests passed on an extracted deployment base with the preserved Saeed quote hotfix and the exact packaged browser asset. The primary button passed in desktop Chromium and Chromium emulating an iPhone Safari viewport, touch and user agent. Synthetic provider fixtures exercised consent, duplex capture, approved model and voice IDs, cancellation and playback. The packaged installer exercised apply, idempotency, automatic restoration and rollback. No physical iPhone test, production install or paid API request was performed.

[Download archive](primary-mic-hotfix.tar.gz) · [SHA-256](SHA256SUMS) · [Install and rollback](../../PRIMARY_MIC_HOTFIX.md)
