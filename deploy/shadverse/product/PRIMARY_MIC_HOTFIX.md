# Creator primary microphone hotfix

The live source marker remains `ed635c067010533919c1b5633523f424ecb25e81`. The two-file archive replaces only the browser's `dist/app.js`. It keeps the live Saeed quote adapter, voice policy, database, keys, server process and infrastructure in place. The package source commit and both app checksums identify the overlay independently of the unchanged live source marker.

The primary microphone in the Creator's main assistant and Voice view uses the session's existing `duplexVoice` capability. It asks for consent to send speech and response text to Nabeghe before opening microphone capture or requesting a server lease. A browser without full-duplex capture or a session without admission receives a Persian status message. Browser recognition remains an explicit separate choice through **یک نوبت با گفتار دستگاه** or existing local voice controls. No automatic fallback occurs. For authenticated and configured Creator sessions, the same provider lease, continuous listening, cancellation, playback, barge-in, paid chat confirmation and particle audio levels remain in the existing pipeline.

## Install

Verify the archive SHA-256 printed in the release handoff. From its extracted directory, run `sudo python3 ./install.py`. The installer verifies the live base and original asset digest, atomically swaps the reviewed browser asset, and checks the exact delivered JavaScript through existing private ingress. It prints the unchanged live voice adapter checksum. It restores the prior asset if validation fails. Refresh the browser to load the new JavaScript. No server restart is needed.

## Rollback

In the same extracted directory run `sudo python3 ./install.py --rollback`, then reload the browser. The installer uses its private verified backup and checks the restored asset through the same ingress. Customer data and server configuration are outside this operation.

## Verification

Desktop Chromium and Chromium with iPhone Safari viewport, touch and user agent opened the real primary button with synthetic audio and provider fixtures. Both confirmed Creator capability exposure, no capture or server lease after declined consent, a Persian error for unsupported duplex capture, approved audio routing using Saeed's real model and voice IDs, zero browser recognizer calls, playback measurement, stopped playback after barge-in and return to listening. No physical iPhone test, production installation or paid request was performed.
