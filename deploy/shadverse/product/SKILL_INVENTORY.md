# OpenClaw skill inventory

The configured Creator can read skill inventory in Administration. The adapter uses the pinned OpenClaw CLI's fixed `gateway call skills.status` for one operator-configured agent. Browser input cannot select the executable, Gateway, agent, refresh policy, RPC or arguments.

| Setting | Value |
| --- | --- |
| `JARVIS_SKILLS_OPENCLAW` | Absolute path to the reviewed OpenClaw executable |
| `JARVIS_SKILLS_STATE` | Owner-only profile directory distinct from product and device inventory state |
| `JARVIS_SKILLS_PORT` | Dedicated local Gateway port, distinct from chat, devices and the product |
| `JARVIS_SKILLS_AGENT` | Exact inventory agent ID |
| `JARVIS_SKILLS_ADMIN` | Exact Creator username, defaulting to the configured Creator chat account |

Use a dedicated, credential-minimal profile with token auth, bind loopback and OpenResponses disabled. Keep its workspace outside all user workspaces. Launch it separately only for approved private live acceptance. The configuration must be a private real file in that profile. The adapter checks the effective file before each bounded query and uses a restricted child environment. The response contains only skill identity, a projected status, bundled state and any valid installed revision reported by OpenClaw. Empty version means OpenClaw did not report a verified linkage. Eligibility describes readiness and does not authorize execution.

This adapter provides discovery and compatibility reporting. It has no provider connections, mutation RPC, installation, invocation or skill-card loading. Controlled activation and disablement require a separately reviewed policy for exact revisions, permissions and the independent execution runtime. No external registry access is needed for this path.

## Executable skill review

The Creator can record a review for an eligible OpenClaw inventory entry only when the inventory reports its exact installed version and a valid file-tree SHA-256 pin. The review allows an exact declared permission subset of owned workspace read and private artifact write. It grants no runtime permission. Revocation aborts matching work in progress. The Guardian skill review pause cancels active reviews and revokes stored reviews; resuming requires fresh review. Actual execution remains disabled and requires a dedicated no-network runtime, bounded resources, approved scope, a fresh digest check of executable files, and no provider credentials.
