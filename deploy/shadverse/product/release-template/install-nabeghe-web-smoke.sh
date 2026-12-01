#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 && ( $# == 1 || ( $# == 2 && ($2 == --creator-chat || $2 == --creator-local-chat || $2 == --ios-voice || $2 == --duplex-voice) ) ) ]]
mode=${2:---web-smoke}
release=nabeghe-web-smoke
case "$mode" in
  --creator-chat) release=nabeghe-chat ;;
  --creator-local-chat) release=nabeghe-local-chat ;;
  --ios-voice) release=ios-voice ;;
  --duplex-voice) release=duplex-voice ;;
esac
bundle=$(realpath -e -- "$1")
unit=jarvis-gc01.service
runtime=/opt/jarvis-gc02
(cd "$bundle" && sha256sum --status -c SHA256SUMS)
commit=$(<"$bundle/SOURCE_COMMIT")
[[ "$commit" =~ ^[a-f0-9]{40}$ ]]
svc=$(systemctl show "$unit" -p User --value)
pid=$(systemctl show "$unit" -p MainPID --value)
[[ -n "$svc" && "$(id -u "$svc")" != 0 && "$pid" =~ ^[1-9][0-9]*$ ]]
node=$(readlink -e -- "/proc/$pid/exe")
# The discovered Node executable is used as the service user only.
facts=$(python3 - "$pid" "$runtime" <<'PY'
import os, stat, sys
from pathlib import Path
from urllib.parse import urlsplit

pid, expected = sys.argv[1:]
proc = Path("/proc") / pid
args = os.fsdecode((proc / "cmdline").read_bytes()).split("\0")
env = dict(item.split("=", 1) for item in os.fsdecode((proc / "environ").read_bytes()).split("\0") if "=" in item)
entrypoints = [Path(expected) / "server.mjs", Path(expected) / "product/server.mjs"]
entry, = (path for path in entrypoints if str(path) in args and path.is_file() and path.resolve() == path)
live = entry.parent
state = Path(env["JARVIS_STATE"]).resolve(strict=True)
policy = Path(env["JARVIS_MODEL_POLICY_FILE"]).resolve(strict=True) if env.get("JARVIS_MODEL_POLICY_FILE") else None
if not state.is_dir() or state.is_relative_to(live) or (policy and policy.is_relative_to(live)):
    raise SystemExit("Protected state and policy must be outside the code directory.")
if (env.get("JARVIS_CUSTOMER_ACCOUNT") or env.get("JARVIS_CUSTOMER_SOCKET") or
        env.get("JARVIS_ALLOW_UNMANAGED_TEST_GATEWAY") == "1" or not env.get("JARVIS_GATEWAY_CREATOR")):
    raise SystemExit("Use the existing managed Creator service.")
token_file = Path(env["JARVIS_GATEWAY_TOKEN_FILE"]).resolve(strict=True)
if token_file.is_relative_to(live):
    raise SystemExit("Protected Gateway token file must be outside the code directory.")
if policy and (not stat.S_ISREG(policy.stat().st_mode) or policy.stat().st_mode & 0o077 or
        policy.stat().st_uid != proc.stat().st_uid or policy.stat().st_size > 262144):
    raise SystemExit("Expected the existing service-owned policy.")
for item in live.iterdir():
    if item.is_symlink() or not (item.name == "dist" and item.is_dir() or
        item.is_file() and item.suffix in (".mjs", ".py")):
        raise SystemExit("Expected a dedicated runtime code directory.")
port = int(env.get("PORT") or "3000")
host = urlsplit(env.get("JARVIS_ORIGIN") or f"http://localhost:{port}").netloc
sock = env.get("JARVIS_PRODUCT_SOCKET") or "-"
if not (0 < port < 65536 and host and "@" not in host and (sock == "-" or sock.startswith("/"))):
    raise SystemExit("Unexpected private product ingress.")
for value in (str(live), str(state), host, sock, str(port)):
    if "\n" in value or "\r" in value:
        raise SystemExit("Unexpected path.")
    print(value)
PY
)
mapfile -t paths <<<"$facts"
live=${paths[0]}
state=${paths[1]}
host=${paths[2]}
socket=${paths[3]}
port=${paths[4]}
current=$(runuser -u "$svc" -- "$node" -p 'require(process.argv[1]).sourceCommit' "$live/dist/guide-version.json")
case "$mode:$current" in
  --web-smoke:87708e5cd5799e0ae25cc6c464271a12a957cb12|--web-smoke:29df67a873be7f8a406ac621d603923cce9e4b0d) ;;
  --creator-chat:bc6557cbd40985ac4c7889a16ebb12c421c14140|--creator-local-chat:b1ae45c00ef66c556be6b587369f2db4a97e1438)
    for policy in nabeghe-chat.json nabeghe-chat-local.json nabeghe-web-smoke.json; do
      [[ ! -e "$state/$policy" && ! -L "$state/$policy" ]]
    done
    ;;
  --ios-voice:1610784042e673d5b10ca0268ed008136dd614ea|--duplex-voice:1610784042e673d5b10ca0268ed008136dd614ea|--duplex-voice:c27eac7ca1f418e0d5914db4892e59e500ac19a5) ;;
  *) printf 'Unexpected active source revision. Current code was preserved.\n' >&2; exit 1 ;;
esac
previous="$live.previous-${commit:0:12}"
failed="$live.failed-${commit:0:12}"
backup="$state/$release-backup-${commit:0:12}"
for path in "$previous" "$failed" "$backup"; do [[ ! -e "$path" && ! -L "$path" ]]; done
stage=$(mktemp -d "$(dirname -- "$live")/.jarvis-release.XXXXXXXX")
swapped=0
stopped=0
cleanup() {
  local result=$?
  trap - EXIT
  if (( result != 0 && stopped )); then
    systemctl stop "$unit" || true
    if (( swapped == 2 )); then mv -T -- "$live" "$failed" || exit 1; fi
    if (( swapped != 0 )); then mv -T -- "$previous" "$live" || exit 1; fi
    systemctl start "$unit" || exit 1
  fi
  rm -rf -- "$stage"
  exit "$result"
}
trap cleanup EXIT
tar --no-same-owner -xzf "$bundle/jarvis-runtime.tar.gz" -C "$stage"
chmod 0755 "$stage"
actual=$(runuser -u "$svc" -- "$node" -p 'require(process.argv[1]).sourceCommit' "$stage/product/dist/guide-version.json")
[[ "$actual" == "$commit" ]]
runuser -u "$svc" -- "$node" "$live/release.mjs" health "$state" >/dev/null
systemctl stop "$unit"
stopped=1
runuser -u "$svc" -- "$node" "$live/release.mjs" backup "$state" "$backup" >/dev/null
runuser -u "$svc" -- "$node" "$stage/product/release.mjs" health "$backup" >/dev/null
mv -T -- "$live" "$previous"
swapped=1
mv -T -- "$stage/product" "$live"
swapped=2
systemctl start "$unit"
curl_args=(--noproxy '*' --fail --silent --max-time 2 --header "Host: $host")
endpoint="http://127.0.0.1:$port/api/guide"
if [[ "$socket" != "-" ]]; then
  curl_args+=(--unix-socket "$socket")
  endpoint="http://localhost/api/guide"
fi
ready=0
for i in {1..20}; do
  if curl "${curl_args[@]}" "$endpoint" | python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("sourceCommit") == sys.argv[1] else 1)' "$commit" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
[[ "$ready" == 1 ]]
systemctl is-active --quiet "$unit"
runuser -u "$svc" -- "$node" "$live/release.mjs" health "$state" >/dev/null
printf 'Installed source with unchanged production policy %s. Previous code: %s\n' "$commit" "$previous"
if [[ "$mode" == --creator-local-chat ]]; then
  printf 'Private state: %s\n' "$state"
fi
