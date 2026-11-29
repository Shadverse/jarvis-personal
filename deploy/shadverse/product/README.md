# جارویس شادوِرس · SHADVERSE JARVIS

The product uses one Persian-first account login. The Creator can use the assistant in the same application via a private server-to-server OpenClaw connection. The [deployment profile](../README.md) remains the way to reach the existing operator tools and device pairing privately. [Platform architecture](../ARCHITECTURE.md)

## Product entry

The homepage opens a Persian-first public preview of Chat, Voice, Vision, Projects, Meetings, Studio and Plans. It uses no guest inference and requests no device permissions. Continuing to a protected section opens the existing sign-in and registration flow in a native dialog. Registration still requires a single-use activation code. A successful sign-in opens the selected section if the role allows it. `/login` opens the dedicated Persian Gate. Unavailable modules display their current status.

## Review the interface

Run the build and open the generated `dist/review.html` in a regular browser. Choose «مشاهدهٔ پیش‌نمایش», then «دستیار صوتی». The controls show the renderer’s states, real local microphone analysis with browser permission, and analysis of a bundled prerecorded sample. The signed-in screen and the local review use the same robotic particle head. [Voice screen, review files and licenses](VOICE_SCREEN.md)

## Run the authenticated preview locally

Use the existing checkout with its locked workspace dependencies installed. The tested runtime is Node 24.22.3 on Linux. Run from the repository root.

```bash
cd deploy/shadverse/product
node build.mjs
export JARVIS_STATE="$(mktemp -d)"
node server.mjs
```

Open http://localhost:3000 on the same computer. The server binds to IPv4 loopback. The local server offers the visual tour alongside the login page. That tour is disabled on external origins. The example starts with a new private directory. To keep local accounts across runs, reuse the same owner-only directory outside Git. The product stores its SQLite database there. Keep that directory separate from OpenClaw state. No default account is supplied.

For an authenticated review, use the same directory in a second terminal and run the following Bash commands from the product directory. Enter a new preview password of at least 12 characters. The password is read without echo.

```bash
read -rs -p 'New preview password: ' gate_password
printf '\n'
printf '%s' "$gate_password" | node manage.mjs creator reviewer
unset gate_password
```

Use `node manage.mjs invite` privately to issue a one-use member code valid for 24 hours. Choose the activation entry on the login screen. Use `node manage.mjs revoke NAME` to invalidate all existing sessions for an account. Revocation permits a later password login.

For the Creator Command Center, set `JARVIS_SESSION_ADMIN` to the exact Creator account name and restart the private product service. If unset, the configured Creator Gateway account owns the capability. It is unavailable if neither identity is configured. The Creator administration panel can revoke member sessions and shows the ten most recent revocations. The database retains the latest 200 events. Revocation denies subsequent authenticated requests with those sessions and permits a new password login. Use the service operator command for Creator-session revocation.

Open Creator administration after signing in through Persian Gate. The overview covers the current instance. Use Accounts for suspension, reactivation, session revocation, permanent revocation and operator-verified recovery. Sign in again before sensitive mutations if the current session is more than 15 minutes old. Use Plans and Codes to issue account-bound Free, Pro or Ultra test grants with an explicit UTC end date. The member redeems the code under Plans. An expired local grant applies Free limits. Accounts with no local grant retain their existing permissions. Commercial tenants still use the isolated operator procedure. [Customer runtime](CUSTOMER_RUNTIME.md) · [Guardian](GUARDIAN.md)

Health reports the running build hash and installed schema. A local prepared version is shown as the running release only when its commit matches the build. Backup status and pending signed updates require operator evidence. [Release center](RELEASE_CENTER.md)

## What each screen can do

| Screen         | Implemented here                                                                                   | Requires later integration                                               |
| -------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Gate           | Username and password, one-time registration-code activation, server-side session and logout       | Public HTTPS proxy cutover and live account sign-in proof                |
| Assistant      | Creator text chat through private OpenClaw, prompt starters, local drafts and attachment selection | Uploaded attachments, import of older Gateway transcripts, member chat |
| Voice          | Browser microphone analysis, local Persian speech and an opt-in foreground conversation loop       | Authorized live Persian device and Gateway acceptance |
| JARVIS Vision  | Explicit camera and screen capture, screenshot upload and selected-frame preview                    | Verified isolated zero-cost vision provider and real device acceptance |
| Workspace      | Session projects, notes, draft history, local file inventory, thumbnails and search                | Tenant-authorized storage and retrieval                                  |
| Subscription   | Free, Pro and Ultra views with monthly and annual terms                                            | Entitlements, metering and purchases                                     |
| Monitoring     | Live browser frame trace, statistics, pause and keyboard inspection                                | Server and billing telemetry                                             |
| Administration | Creator-only account directory, operator CLI for codes and session revocation                      | Additional administrative operations in the browser                      |

Drafts and selections clear at sign-out. The product restores completed text and voice turns for the signed-in Creator from private SQLite. OpenClaw keeps the conversation on its existing storage path, using a dedicated session for the configured Creator. Existing paired-device tools and conversations remain on the private Control UI. The service worker stores no application data.

## Private text files and memory

In a signed-in workspace, **Memory** saves explicit personal notes or notes under the selected private project. The Creator can select one exact saved revision for the next text message. Sending shares that note with the configured model in a separate Gateway session. The product transcript saves the visible message and reply, and the reply can quote the note. OpenClaw may retain the selected-note turn on its existing storage path. **Files** accepts UTF-8 TXT, Markdown and CSV for private storage, literal-text preview and download. Limits are 1 MiB per document, 10 MiB and 50 files per account. Deletion asks for confirmation. Files are kept in the owner-only product database and are not passed to OpenClaw. The preview doesn't interpret Markdown, CSV formulas or executable markup.

For larger uploads during private staging, allow up to 1400 KiB of request body specifically at `/api/documents` in the staging proxy. The application independently enforces the decoded limit and account quota. Use protected staging storage and synthetic test files.

## Authentication boundary

The application hashes passwords with individually salted scrypt (N=32768, r=8, p=3). Each successful login creates a random session token. SQLite stores its SHA-256 digest and a separate CSRF value. The four-hour cookie uses the __Host- prefix, Secure, HttpOnly and SameSite=Strict. The server enforces expiry and role checks. JSON state changes require the configured origin and logout also requires the session CSRF token. Login and activation share persistent limits of eight attempts per username and forty per socket IP per ten minutes. Four password operations can run concurrently per server process.

### Prepare the HTTPS cutover

1. Keep OpenClaw on IPv4 loopback with token authentication and the existing device-pairing and tool restrictions. Enable `gateway.http.endpoints.responses.enabled` on the private Gateway after approval. This endpoint grants owner privileges to the server-held credential. It must stay private. [OpenClaw OpenResponses API](https://docs.openclaw.ai/gateway/openresponses-http-api)
2. Use the same owner-only JARVIS state directory to preserve existing application accounts and invite codes. If the Creator has only an edge Basic Auth account, provision that Creator’s application account with `manage.mjs creator NAME` before the cutover. Set `JARVIS_GATEWAY_CREATOR` to that exact application username. Give the application a token file owned by its service account at mode 0600, outside the checkout and static root. Set `JARVIS_GATEWAY_TOKEN_FILE` to its absolute path and `JARVIS_GATEWAY_PORT` if the private port differs from 18789. Restart the application to reload a rotated token. The Gateway token and provider credential are never supplied by the browser.
3. Bind the application to loopback and set `JARVIS_ORIGIN` to the exact HTTPS origin. At the HTTPS edge, route the entire product host to the application only, preserve its Host header, and disable Basic Auth on that host's application route. Eliminate the old public upstream mapping to Gateway HTTP and WebSocket paths on that host. Retain private operator access. The application ignores forwarded IP headers, so one edge shares the 40-attempt socket ceiling. Confirm that ceiling is appropriate for the Creator launch before changing the public host.

From the staging shell with the same Gateway environment as the application, run:

```bash
node manage.mjs check-gateway
```

The command uses the application's owner-only token file and direct IPv4 loopback transport. It sends two empty Responses requests and checks that the Gateway rejects anonymous access and rejects the authenticated body at schema validation. `ready_for_live_review` confirms those checks. The command sends no model prompt and reports only a status code. Follow the private staging guide to verify real Persian inference and a follow-up turn. [Creator staging acceptance](PHASE_04_STAGING.md)

For an NGINX HTTPS virtual host whose product process uses port 3000, the route is:

```nginx
location / {
    auth_basic off;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $http_host;
    proxy_set_header Authorization "";
    proxy_read_timeout 130s;
}
```

Before touching production, validate the actual HTTPS edge configuration on an isolated host, then sign in once with a test Creator account and send a real turn through the approved existing model. Confirm that an invited member cannot reach that Gateway, that browsers receive no Basic challenge or Gateway credentials, and that direct HTTP and WebSocket Gateway routes remain private. Save the current virtual-host configuration for rollback. Rollback restores the previous host mapping and its existing Basic Auth together. Neither step requires changing OpenClaw device pairings or provider credentials.

## Reproduce verification

After building, run the following from this directory. The visual suite expects the local preview at port 3000. Set CHROMIUM to a compatible local browser executable if necessary.

```bash
node --test tests/auth.test.mjs tests/assistant.test.mjs
node tests/workspace.mjs
node tests/visual.mjs
node tests/mobile-performance.mjs
node tests/record-review.mjs /absolute/review-mobile.mp4
# Signed-in Chromium captures, isolated fixture server, optional MP4s and measurements
JARVIS_RECORD_REVIEW=1 node tests/cinematic-review.mjs /absolute/review-directory
```

From the repository root, run the upstream regression selection.

```bash
OPENCLAW_VITEST_RUNTIME=node node scripts/run-vitest.mjs \
  src/agents/gateway-tool-policy.test.ts \
  src/plugins/provider-openai-chatgpt-oauth.test.ts \
  ui/src/i18n/test/translate.test.ts
```

SHADVERSE © · OpenClaw MIT attribution and the bundled font licenses are included in web/.

JARVIS Vision holds one selected frame locally. Inference is disabled by default. Follow [Restricted vision staging](VISION_STAGING.md) before enabling it.

**Scheduled summaries** in Workspace → Projects produces a private once-only or recurring completed-task count. The product checks for due schedules at startup and every 15 seconds while running. A recurring schedule runs once on recovery and resumes its 24-hour cadence. Pause and cancel are account-scoped. The latest result is displayed in the same Workspace panel.

Task follow-ups and optional summary alerts appear in the same private Workspace panel. Complete a followed task to suppress its next alert. Acknowledge a notice to remove it from the inbox. The product retains up to 100 notices per account and lets you clear acknowledged records.
