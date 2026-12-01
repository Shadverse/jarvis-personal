#!/usr/bin/env python3
"""Install private local-chat configuration after key rotation, without network access."""
import getpass
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import warnings
from pathlib import Path

UNIT = "jarvis-gc01.service"
RUNTIME = Path("/opt/jarvis-gc02")


def main():
    if os.geteuid() != 0 or len(sys.argv) != 3:
        raise SystemExit("Usage: sudo python3 configure.py PRIOR_LOCAL_RIAL PER_DISPATCH_LOCAL_RIAL")
    os.umask(0o077)
    prior, each = map(int, sys.argv[1:])
    if prior < 0 or each < 1 or prior + each > 100_000:
        raise SystemExit("Both allocations must fit within 100,000 IRR.")
    pid = int(subprocess.check_output(["systemctl", "show", UNIT, "-p", "MainPID", "--value"], text=True))
    if pid < 1:
        raise SystemExit("The Creator unit is inactive.")
    proc = Path("/proc") / str(pid)
    uid = proc.stat().st_uid
    args = os.fsdecode((proc / "cmdline").read_bytes()).split("\0")
    live, = (p for p in (RUNTIME, RUNTIME / "product") if str(p / "server.mjs") in args and p.resolve() == p)
    env = dict(item.split("=", 1) for item in os.fsdecode((proc / "environ").read_bytes()).split("\0") if "=" in item)
    state = Path(env["JARVIS_STATE"]).resolve(strict=True)
    info = state.stat()
    if (not uid or not stat.S_ISDIR(info.st_mode) or info.st_uid != uid or info.st_mode & 0o077
            or state.is_relative_to(live) or env.get("JARVIS_CUSTOMER_ACCOUNT") or env.get("JARVIS_CUSTOMER_SOCKET")):
        raise SystemExit("Expected the existing private Creator service.")
    expected = Path(__file__).with_name("SOURCE_COMMIT").read_text().strip()
    if json.loads((live / "dist/guide-version.json").read_text())["sourceCommit"] != expected:
        raise SystemExit("Install and verify the matching package first.")
    policy = state / "nabeghe-chat-local.json"
    if any(os.path.lexists(state / name) for name in
           ("nabeghe-chat-local.json", "nabeghe-chat.json", "nabeghe-web-smoke.json")):
        raise SystemExit("Disarm the existing activation files first. Keep the SQLite ledger.")

    warnings.simplefilter("error", getpass.GetPassWarning)
    key = getpass.getpass("Paste the newly rotated Nabeghe key (hidden): ").strip()
    if not re.fullmatch(r"sk-nabegheapi-[A-Za-z0-9_-]{8,240}", key):
        raise SystemExit("Invalid key format.")
    key_path = state / "nabeghe-chat-local.key"
    try:
        with key_path.open("x", encoding="utf-8") as handle:
            handle.write(key)
            os.fchown(handle.fileno(), uid, -1)
    except FileExistsError:
        raise SystemExit("An experimental key already exists. Move it out of the state directory first.") from None
    try:
        fd, scratch = tempfile.mkstemp(prefix=".nabeghe-chat-local-", dir=state)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump({"keyFile": str(key_path), "priorAllocationRial": prior, "requestAllocationRial": each}, handle)
                os.fchown(handle.fileno(), uid, -1)
            os.link(scratch, policy)
        finally:
            Path(scratch).unlink(missing_ok=True)
    except BaseException:
        key_path.unlink(missing_ok=True)
        raise
    print("Private configuration saved. No provider request was sent. Restart only the Creator service.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError, getpass.GetPassWarning):
        raise SystemExit("Could not configure Creator chat. No provider request was sent.") from None
