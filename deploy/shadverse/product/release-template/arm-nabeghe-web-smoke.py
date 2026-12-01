#!/usr/bin/env python3
"""Operator-only arming and cleanup. This script makes no network requests."""
import getpass
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
import warnings
from pathlib import Path

UNIT = "jarvis-gc01.service"
RUNTIME = Path("/opt/jarvis-gc02")
TEMP = Path("/run/shadverse-nabeghe-web-smoke")
EPHEMERAL = TEMP / "key"

def main():
    if os.geteuid() != 0 or len(sys.argv) not in (2, 3):
        raise SystemExit("Usage: sudo python3 arm.py REMAINING_RIAL [EXISTING_PRIVATE_KEY_FILE] or --disarm")
    os.umask(0o077)
    pid = int(subprocess.check_output(["systemctl", "show", UNIT, "-p", "MainPID", "--value"], text=True).strip())
    if pid < 1:
        raise SystemExit("The Creator unit is inactive.")
    proc = Path("/proc") / str(pid)
    uid = proc.stat().st_uid
    args = os.fsdecode((proc / "cmdline").read_bytes()).split("\0")
    live, = (p for p in (RUNTIME, RUNTIME / "product") if str(p / "server.mjs") in args and p.resolve() == p)
    env = dict(item.split("=", 1) for item in os.fsdecode((proc / "environ").read_bytes()).split("\0") if "=" in item)
    state = Path(env["JARVIS_STATE"]).resolve(strict=True)
    state_stat = state.stat()
    if not uid or not stat.S_ISDIR(state_stat.st_mode) or state_stat.st_uid != uid or state_stat.st_mode & 0o077:
        raise SystemExit("Expected the Creator unit's existing private state.")
    arm = state / "nabeghe-web-smoke.json"
    if sys.argv[1:] == ["--disarm"]:
        arm.unlink(missing_ok=True)
        if TEMP.is_dir() and not TEMP.is_symlink() and TEMP.stat().st_uid == 0:
            EPHEMERAL.unlink(missing_ok=True)
            TEMP.rmdir()
        print("Activation and optional temporary copy removed. SQLite evidence retained.")
        return

    maximum = int(sys.argv[1])
    if not 1 <= maximum <= 100_000 or arm.exists() or arm.is_symlink():
        raise SystemExit("Invalid remaining budget or an activation file already exists.")
    expected = Path(__file__).with_name("SOURCE_COMMIT").read_text().strip()
    if json.loads((live / "dist/guide-version.json").read_text())["sourceCommit"] != expected:
        raise SystemExit("Install and verify the matching package first.")
    if env.get("JARVIS_CUSTOMER_ACCOUNT") or env.get("JARVIS_CUSTOMER_SOCKET"):
        raise SystemExit("Use the existing Creator runtime.")
    print("Verify the Nabeghe-side spendable ceiling is at most this amount after prior experiment debits,")
    print("including usable credits, and that auto-recharge is off.")
    if input("Type LIMITED to attest: ") != "LIMITED":
        raise SystemExit("Stopped without arming.")

    copied = False
    helper_file = None
    try:
        if len(sys.argv) == 3:
            key_file = Path(sys.argv[2])
            info = key_file.lstat()
            if (not key_file.is_absolute() or key_file.resolve() != key_file
                    or not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_mode & 0o077):
                raise SystemExit("Use an existing service-owned private raw Nabeghe key file.")
        else:
            warnings.simplefilter("error", getpass.GetPassWarning)
            key = getpass.getpass("Existing Nabeghe API key: ").strip()
            if not re.fullmatch(r"sk-nabegheapi-[A-Za-z0-9_-]{8,240}", key):
                raise SystemExit("Invalid key format.")
            TEMP.mkdir(mode=0o711)
            copied = True
            TEMP.chmod(0o711)
            key_file = EPHEMERAL
            with key_file.open("x", encoding="utf-8") as handle:
                handle.write(key)
                os.fchown(handle.fileno(), uid, -1)

        fd, helper_file = tempfile.mkstemp(prefix=".nabeghe-web-smoke-", dir=state)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"confirmation": "nabeghe_web_smoke_once", "keyFile": str(key_file),
                       "maxSpendableRial": maximum, "autoRechargeDisabled": True,
                       "expiresAt": int(time.time() * 1000) + 10 * 60_000}, handle)
            os.fchown(handle.fileno(), uid, -1)
        os.link(helper_file, arm)
    except BaseException:
        if copied:
            EPHEMERAL.unlink(missing_ok=True)
            TEMP.rmdir()
        raise
    finally:
        if helper_file:
            Path(helper_file).unlink(missing_ok=True)
    print("Armed for ten minutes. Open Creator Administration → Models and approve the single request.")

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError, getpass.GetPassWarning):
        raise SystemExit("Could not manage the Creator smoke activation. No request was sent.") from None
