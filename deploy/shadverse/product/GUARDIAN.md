# Creator Guardian

The existing designated session administrator can suspend or restore a member in the Creator administration panel. Suspension invalidates active sessions and blocks password login. Restoration requires a fresh login. Creator accounts and commercial instances are outside this directory. Apply isolated tenant entitlements locally on each tenant using its operator CLI.

The same administrator can pause inference or reviewed device actions. Inference includes Creator chat, voice turns, vision and research. Requests already admitted are signaled to stop. The product discards incomplete replies and preserves ambiguous usage accounting. A device action already forwarded may still take effect. Resuming device actions requires a fresh preview, including for approvals created before the pause.

Pauses persist across service restarts. Secured endpoints reject paused operations independently of browser state. The product retains the last 200 changes and projects the most recent 20 without session or credential information. The controls operate on the existing single product instance and do not modify upstream services.
