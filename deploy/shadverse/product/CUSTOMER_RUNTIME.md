# Isolated customer runtime

A commercial customer uses one dedicated JARVIS process, database and HTTPS hostname. An account on the existing Creator instance does not become a commercial tenant. Keep the tenant proxy limited to its own product socket. If the operator approves the forwarded client-IP opt-in, the proxy must replace the trusted header on its private Unix connection. Session authorization remains independent of client IP. [F06 live security gate](../../../F06_LIVE_SECURITY_GATE.md) Provision a fresh private state directory for each customer. The first open binds the database to the exact normalized member name and HTTPS origin. The server and operator CLI reject legacy data, a different tenant, or an attempt to open customer state as a Creator runtime.

## Local or future private staging configuration

| Setting | Per-customer value |
| --- | --- |
| `JARVIS_CUSTOMER_ACCOUNT` | The exact activation username |
| `JARVIS_ORIGIN` | Dedicated HTTPS origin on port 443, for example `https://tenant-a.example.invalid` |
| `JARVIS_STATE` | Fresh owner-only absolute state directory outside the source checkout |
| `JARVIS_CUSTOMER_SOCKET` | Absolute socket path in a service-owned directory with mode 0700 or 0750 |

For each tenant use a distinct unprivileged Linux service UID and group, a private state directory (0700), read-only application source, and an isolated writable runtime directory. The proxy may access that tenant's socket directory and socket through the tenant's group. Tenant service accounts must never join each other's groups or the Creator service group. Route each tenant hostname solely to its socket, preserve the Host header, terminate TLS at the proxy, and keep session cookies host-only. Restrict the customer process to Unix sockets, for example using systemd `RestrictAddressFamilies=AF_UNIX` and `IPAddressDeny=any`. Deny access to Creator state, sockets, secrets and other tenant paths. Start with an allowlisted environment free of OpenClaw, provider, or platform credentials. Do not reuse the Creator's local trust configuration or assign a general network proxy to the tenant process.

Run `node manage.mjs invite` privately under the tenant's service identity and settings. Redeem the single-use code using the configured member name. The customer process does not start a Gateway or load Creator provider, research, vision, Bootstrap, paired-device or document-worker configuration. An explicitly provisioned and separately approved customer may use the F01 tenant-only Unix transport. The customer can use local projects, tasks, notes, supported text documents, and workflows in its own state. Inference is closed by default. A reviewed F01 tenant profile enables only its allowed text routes. External connectors, executable skills, voice, vision, paired-device actions and binary document processing remain disabled.

## Recovery and retirement

Back up and restore each tenant separately with the operator's [SQLite procedure](RELEASE_CENTER.md). Uploaded product documents are SQLite BLOBs and are included. Preserve the state binding on restore and use the same customer hostname and account. Restored sessions and invitation codes are invalidated. Keep backups under the tenant's custody and disposition policy. Before approved retirement, stop the service, remove the hostname routing and revoke its sessions. Dispose of only that tenant's state and backups according to the approved retention policy. Automated account deletion and migration from existing Creator-instance member accounts are separate work.

The local test runs three actual JARVIS processes and a synthetic Creator Gateway. It exercises cross-process cookies, resource IDs, role changes, denied provider routes and restored binding. The local fixture runs under one OS user. Distinct service UID and container policies, HTTPS proxy mapping, actual providers and physical devices require private-staging acceptance.

## Local commercial entitlements

An activated tenant starts on Free. The effective plan is checked by the server, including on direct API calls. Local limits are initial product policy and carry no price.

| Local allowance | Free | Pro | Ultra |
| --- | ---: | ---: | ---: |
| Projects | 5 | 25 | 50 |
| Notes across scopes | 25 | 75 | 100 |
| Stored documents | 10 | 25 | 50 |
| Document bytes | 1 MiB | 5 MiB | 10 MiB |
| Scheduled project workflows | No | Yes | Yes |
| Meeting entitlement when a meeting runtime exists | No | Yes | Yes |

Run the commands below only under the operator-controlled service identity for the intended tenant. The enrollment code and account setup remain unchanged.

```sh
node manage.mjs entitlement show
node manage.mjs entitlement set pro monthly 2027-01-01
node manage.mjs entitlement suspend
node manage.mjs entitlement restore
node manage.mjs entitlement revoke
```

Supply an explicit future UTC expiration date for each monthly or annual grant. Suspension, expiry and revocation stop both authenticated access and background workflow execution. Suspension and revocation remove sessions and activation codes. Renewal after expiry also removes stale sessions. A revoked plan stays disabled. Downgrades retain existing content and block new writes that would exceed the active caps. A downgrade to Free pauses scheduled execution and prevents new schedules. Customers can still cancel schedules.

The latest 200 changes are recorded in the tenant's private SQLite audit. The server exposes the current entitlement to that authenticated customer. External connectors, voice, vision, paired devices, the meeting runtime and payments remain disabled. Models are closed without a separately approved profile and route for the current tier. The tenant operator assigns plans in that tenant’s database. The Creator Command Center administers test members in the Creator instance. Billing remains closed.

Use the F01 operator procedure before enabling customer text. Product tests exercise a simulated Unix-socket peer and do not establish OS/runtime isolation on the target or real account eligibility. [Intelligence Core](INTELLIGENCE_CORE.md)

### Account-bound test grants

After registration, run `node manage.mjs plan-code issue PLAN TERM YYYY-MM-DD` in a private interactive session under the intended tenant service identity. Deliver the displayed code privately to that member, who enters it under Plans in the same tenant. The code expires within 24 hours. Reissue invalidates unused codes for that account. Use `node manage.mjs plan-code list` to view nonsecret references and `node manage.mjs plan-code revoke REF` to revoke a pending code. Renew an already expired tenant through the existing `entitlement set` command before the member can sign in. Restoring a backup revokes outstanding grants and preserves redeemed entitlements. Settlement and live provisioning remain separately gated.
