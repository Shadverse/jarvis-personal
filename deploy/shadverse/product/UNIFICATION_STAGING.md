# Private staging cutover for the product unification candidate

Use the existing Ubuntu private staging unit and allowlist. Run after separate Creator acceptance, only on the authorized staging environment. This update replaces the dedicated staging code directory in place and restarts one service. The existing systemd unit, environment files, Nginx, TLS, encrypted state location, unrelated services and credentials stay in place. The package requires the existing supported Node 24 or 26 binary with SQLite, GNU tar, curl, Bash and sudo. [Release files](review/product-unification/README.md)

## Windows PowerShell

Run from an authorized private network with existing GitHub access and a previously verified SSH host key. Enter the existing authorized SSH alias or user@host at the prompt.

```powershell
$ErrorActionPreference = 'Stop'
$Release = 'jarvis-unification-20261130-949b5cbf8399'
$Digest = '3d2b460908e27809c80ecbfa5d1abf559f28d78af55d145b1e40188e92e42c77'
$Target = Read-Host 'Existing authorized SSH alias or user@host'
$Checkout = Join-Path $env:TEMP ($Release + '-' + [guid]::NewGuid())
$Relative = 'deploy/shadverse/product/review/product-unification'
git clone --depth 1 --filter=blob:none --sparse --single-branch --branch feature/shadverse-product-recovery https://github.com/Shadverse/jarvis-personal.git $Checkout
if ($LASTEXITCODE) { throw 'GitHub checkout failed' }
git -C $Checkout sparse-checkout set $Relative
if ($LASTEXITCODE) { throw 'Could not extract release files' }
$Archive = Join-Path $Checkout "$Relative/jarvis-runtime.tar.gz"
if ((Get-FileHash $Archive -Algorithm SHA256).Hash -ne $Digest) { throw 'Release checksum mismatch' }
ssh -o StrictHostKeyChecking=yes $Target "umask 077; mkdir -p ~/$Release"
if ($LASTEXITCODE) { throw 'Cannot prepare the staging inbox' }
scp -o StrictHostKeyChecking=yes $Archive "${Target}:~/$Release/"
if ($LASTEXITCODE) { throw 'Transfer failed' }
ssh -t -o StrictHostKeyChecking=yes $Target
```

## Existing Ubuntu staging service

Before cutover, confirm the private hostname is available to the intended devices and denied outside the approved network. Verify that the dedicated virtual host cannot reach the Gateway and that all paid routes, payment flows and automatic fallback are disabled. Keep unapproved text, Vision, research and external provider routes closed. Verify actual encryption and custody for both state and backups with the host operator. Existing credentials and configuration stay on the server. [Ingress checks](LIVE_ACTIVATION.md#1-audit-from-the-authorized-workstation)

Paste into the authorized SSH shell. Use the actual unit, code directory, state, encrypted backup root and active Node path from the verified staging configuration. The code directory must be a dedicated ordinary directory with no state, secrets, mounted subdirectories, shared code consumers or operator files required by the service. Its parent must be root-controlled and writable by the operator through sudo. The backup root must be owner-only, on the same verified encrypted filesystem as state, and large enough for the backup, recovery rehearsal and failed-state retention. If the existing layout differs, stop before the service is stopped.

```bash
set -euo pipefail
umask 077
ID=jarvis-unification-20261130-949b5cbf8399
COMMIT=949b5cbf8399aca5b6ab81ef7a1a6372f92b028d
UNIT=jarvis-gc01.service
sudo systemctl show "$UNIT" -p User -p ExecStart -p WorkingDirectory -p StateDirectory
read -rp 'Existing absolute product code directory: ' LIVE
read -rp 'Existing absolute Node binary: ' NODE
read -rp 'Exact existing JARVIS_STATE: ' STATE
read -rp 'Existing encrypted service-owned backup directory: ' BACKUP_ROOT
SVC=$(sudo systemctl show "$UNIT" -p User --value)
test -n "$SVC"
test "$SVC" != root
test "$LIVE" = "$(realpath -e -- "$LIVE")"
test -x "$NODE"
sudo test -f "$LIVE/server.mjs"
sudo test -f "$LIVE/release.mjs"
sudo systemctl is-active --quiet "$UNIT"
PID=$(sudo systemctl show "$UNIT" -p MainPID --value)
sudo "$NODE" - "$PID" "$NODE" "$LIVE" "$STATE" <<'JS'
const fs = require('node:fs');
const [pid, node, product, state] = process.argv.slice(2);
const proc = '/proc/' + pid;
const args = fs.readFileSync(proc + '/cmdline','utf8').split('\0');
const env = fs.readFileSync(proc + '/environ','utf8').split('\0');
const get = (key) => env.find(value => value.startsWith(key + '='))?.slice(key.length + 1);
if (fs.realpathSync(proc + '/exe') !== fs.realpathSync(node) ||
    !args.includes(product + '/server.mjs') ||
    get('JARVIS_STATE') !== state ||
    get('JARVIS_ORIGIN') !== 'https://jarvis.shadverse.ir') {
  throw Error('The supplied paths do not match the running private staging service.');
}
if (get('JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY') === '1') throw Error('The unmanaged test Gateway is enabled.');
const policyPath = get('JARVIS_MODEL_POLICY_FILE');
if (policyPath) {
  const policy = JSON.parse(fs.readFileSync(policyPath,'utf8'));
  if (policy.dailySpendMicros !== 0 || !Array.isArray(policy.routes) || policy.routes.length)
    throw Error('Review and close the existing model policy before this initial private staging update.');
}
JS
sudo nginx -t
sudo findmnt -T "$STATE" -o SOURCE,TARGET,FSTYPE
sudo findmnt -T "$BACKUP_ROOT" -o SOURCE,TARGET,FSTYPE
test "$(sudo stat -c %d -- "$STATE")" = "$(sudo stat -c %d -- "$BACKUP_ROOT")"
sudo -u "$SVC" test -w "$BACKUP_ROOT"
sudo -u "$SVC" "$NODE" -e 'const {DatabaseSync}=require("node:sqlite"); new DatabaseSync(":memory:").close()'
PREV="$LIVE.previous-$ID"
BACKUP="$BACKUP_ROOT/$ID-pristine"
REHEARSAL="$BACKUP_ROOT/$ID-rehearsal"
sudo test ! -e "$PREV"
sudo test ! -e "$BACKUP"
sudo test ! -e "$REHEARSAL"
OLD_COMMIT=$(curl --max-time 10 -fsS https://jarvis.shadverse.ir/api/guide | "$NODE" -pe 'JSON.parse(require("node:fs").readFileSync(0)).sourceCommit')
[[ "$OLD_COMMIT" =~ ^[0-9a-f]{40}$ ]]
SCHEMA=$(sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE" | "$NODE" -pe 'JSON.parse(require("node:fs").readFileSync(0)).schema')
printf 'Previous source %s, SQLite schema %s\n' "$OLD_COMMIT" "$SCHEMA"
cd "$HOME/$ID"
printf '%s  jarvis-runtime.tar.gz\n' 3d2b460908e27809c80ecbfa5d1abf559f28d78af55d145b1e40188e92e42c77 | sha256sum -c -
STAGE=$(sudo mktemp -d "$(dirname -- "$LIVE")/.jarvis-release.XXXXXXXX")
sudo tar --no-same-owner -xzf jarvis-runtime.tar.gz -C "$STAGE"
test "$(sudo "$NODE" -p 'require(process.argv[1]).sourceCommit' "$STAGE/product/dist/guide-version.json")" = "$COMMIT"

sudo systemctl stop "$UNIT"
if ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" backup "$STATE" "$BACKUP" ||
   ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" rollback "$BACKUP" "$REHEARSAL" "$SCHEMA" ||
   ! sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$REHEARSAL"; then
  sudo systemctl start "$UNIT"
  exit 1
fi
if ! sudo mv -T -- "$LIVE" "$PREV"; then
  sudo systemctl start "$UNIT"
  exit 1
fi
if ! sudo mv -T -- "$STAGE/product" "$LIVE"; then
  sudo mv -T -- "$PREV" "$LIVE"
  sudo systemctl start "$UNIT"
  exit 1
fi
sudo systemctl start "$UNIT"
sudo systemctl is-active "$UNIT"
sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE"
```

Run HTTPS verification from the approved network, using Windows PowerShell if the staging host itself cannot reach the private virtual host. If version, access or recovery checks fail, keep invitations closed and follow rollback.

```powershell
$Origin = 'https://jarvis.shadverse.ir'
if ((Invoke-RestMethod -TimeoutSec 15 "$Origin/api/guide").sourceCommit -ne '949b5cbf8399aca5b6ab81ef7a1a6372f92b028d') { throw 'Incorrect staging revision' }
foreach ($Path in '/api/session','/api/business','/api/admin/reports') {
  $Status = curl.exe --max-time 15 -sS -o NUL -w '%{http_code}' "$Origin$Path"
  if ($LASTEXITCODE -or $Status -ne '401') { throw "Anonymous access check failed for $Path" }
}
$GatewayStatus = curl.exe --max-time 15 -sS -o NUL -w '%{http_code}' "$Origin/v1/responses"
if ($LASTEXITCODE -or $GatewayStatus -notin @('403','404')) { throw 'Gateway path is not confirmed closed' }
```

## Rollback

Use the same verified SSH values from cutover, including the previous source and numeric SQLite schema. If the shell closed, set those values again from the cutover output and verified staging paths. Perform this with the same service stopped and the encrypted backup mounted. The recovered copy revokes active sessions and pending codes. Post-cutover SQLite records are retained separately in the encrypted failed-state directory. Credentials outside SQLite remain in place. If a command fails partway, leave the unit stopped and reconcile the retained files before retrying.

```bash
RECOVER="$BACKUP_ROOT/$ID-recovered"
FAILED="$BACKUP_ROOT/$ID-failed"
sudo test -d "$PREV"
sudo test ! -e "$LIVE.failed-$ID"
sudo -u "$SVC" "$NODE" "$PREV/release.mjs" rollback "$BACKUP" "$RECOVER" "$SCHEMA"
sudo -u "$SVC" "$NODE" "$PREV/release.mjs" health "$RECOVER"
sudo -u "$SVC" mkdir -m 0700 -- "$FAILED"
sudo systemctl stop "$UNIT"
for file in gate.sqlite gate.sqlite-wal gate.sqlite-shm gate.sqlite-journal; do
  if sudo test -e "$STATE/$file"; then sudo -u "$SVC" mv -- "$STATE/$file" "$FAILED/"; fi
done
sudo -u "$SVC" mv -- "$RECOVER/gate.sqlite" "$STATE/"
sudo mv -T -- "$LIVE" "$LIVE.failed-$ID"
sudo mv -T -- "$PREV" "$LIVE"
sudo -u "$SVC" "$NODE" "$LIVE/release.mjs" health "$STATE"
sudo systemctl start "$UNIT"
sudo systemctl is-active "$UNIT"
test "$(curl --retry 4 --retry-all-errors --max-time 15 -fsS https://jarvis.shadverse.ir/api/guide | "$NODE" -pe 'JSON.parse(require("node:fs").readFileSync(0)).sourceCommit')" = "$OLD_COMMIT"
```

## Invitation-only acceptance and OpenRouter

- After HTTPS and private ingress checks, sign in as the existing Creator. In Creator Administration issue two or three individual one-time invitations and send each directly to its authorized recipient. Each recipient uses their own Persian Gate account. Keep registration and account recovery under existing controls. Use synthetic records to verify isolated business, conversation and memory data and FREE/PRO/ULTRA assignments through the existing plan controls. Confirm members cannot access Creator endpoints. Payments stay disabled.
- Stage with no newly admitted models. No exact OpenRouter model ID was supplied for this release. Keep the managed model policy at `dailySpendMicros: 0` with an empty route allowlist until a specific model is explicitly approved. Preserve credentials and credentials files. [Closed policy and verified routing fields](MODEL_POLICY.md)
- For a separately approved exact OpenClaw key `openrouter/<provider>/<model>:free`, run `node gateway-catalog.mjs "$APPROVED_MODEL"` and `openclaw models list --agent main --json` in the authorized isolated profile. Confirm account/region eligibility, permitted data use, quota, current input/output and other applicable zero costs, the actual upstream restriction and disabled OpenClaw and OpenRouter fallbacks. Pin one explicit route with a daily cap, zero price ceiling and disabled provider fallback. Use the existing 0600 model policy and the no-inference `manage.mjs check-gateway` preflight before any separately authorized synthetic inference. If pricing or fallback enforcement cannot be demonstrated, leave the route closed. [OpenRouter admission and browser acceptance](LIVE_ACTIVATION.md)
