#!/usr/bin/env python3
"""Install or roll back the primary microphone browser bundle on the live duplex base."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
from urllib.parse import urlsplit

UNIT = "jarvis-gc01.service"
BASE = "ed635c067010533919c1b5633523f424ecb25e81"
RUNTIME = Path("/opt/jarvis-gc02")
OLD_APP = "79234da8d8e53a6efa894bdfc13e40c56b4d0b957d0f0f3ae3318a38961a0aa2"
NEW_APP = "@APP_SHA256@"


def digest(data):
    return sha256(data).hexdigest()


def read_regular(path):
    if not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError(f"Expected a regular file at {path}.")
    return path.read_bytes()


def creator_runtime():
    pid = int(subprocess.check_output(["systemctl", "show", UNIT, "-p", "MainPID", "--value"], text=True))
    if pid < 1:
        raise ValueError("The Creator service is inactive.")
    proc = Path("/proc") / str(pid)
    args = os.fsdecode((proc / "cmdline").read_bytes()).split("\0")
    live, = (p for p in (RUNTIME, RUNTIME / "product") if str(p / "server.mjs") in args and p.resolve() == p)
    env = dict(item.split("=", 1) for item in os.fsdecode((proc / "environ").read_bytes()).split("\0") if "=" in item)
    if (proc.stat().st_uid == 0 or env.get("JARVIS_CUSTOMER_ACCOUNT") or env.get("JARVIS_CUSTOMER_SOCKET")
            or not env.get("JARVIS_GATEWAY_CREATOR") or (live / "dist").is_symlink()):
        raise ValueError("Expected the existing managed Creator service and dedicated dist directory.")
    if json.loads(read_regular(live / "dist/guide-version.json")).get("sourceCommit") != BASE:
        raise ValueError("The deployed source marker is outside this hotfix's supported base.")
    port = int(env.get("PORT") or "3000")
    host = urlsplit(env.get("JARVIS_ORIGIN") or f"http://localhost:{port}").netloc
    socket = env.get("JARVIS_PRODUCT_SOCKET")
    if not (0 < port < 65536 and host and "@" not in host and (not socket or socket.startswith("/"))):
        raise ValueError("Unexpected private service ingress.")
    args = ["curl", "--noproxy", "*", "--silent", "--fail", "--max-time", "8", "--header", "Host: " + host]
    if socket:
        args += ["--unix-socket", socket]
    url = "http://localhost/app.js" if socket else f"http://127.0.0.1:{port}/app.js"
    return live, [*args, url]


def replace_asset(path, data, info):
    fd, scratch = tempfile.mkstemp(prefix=".primary-mic-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
            os.fchown(file.fileno(), info.st_uid, info.st_gid)
            os.fchmod(file.fileno(), stat.S_IMODE(info.st_mode))
        os.replace(scratch, path)
    finally:
        Path(scratch).unlink(missing_ok=True)


def check_asset(command, expected):
    delivered = subprocess.check_output(command)
    if digest(delivered) != expected:
        raise ValueError("Private ingress did not serve the expected JavaScript.")


def change(live, command, package, rollback):
    app = live / "dist/app.js"
    backup = live.parent / f".jarvis-primary-mic-{NEW_APP[:12]}.previous.js"
    adapter = live / "duplex-voice.mjs"
    original = read_regular(app)
    info = app.lstat()
    voice_checksum = digest(read_regular(adapter))
    before = digest(original)
    if before not in (OLD_APP, NEW_APP):
        raise ValueError("The active JavaScript does not match the reviewed base or hotfix.")
    if rollback:
        desired = read_regular(backup)
        expected = OLD_APP
    else:
        desired = read_regular(package / "app.js")
        expected = NEW_APP
    if digest(desired) != expected:
        raise ValueError("Replacement JavaScript checksum mismatch.")
    check_asset(command, before)
    if before != expected:
        if not rollback:
            try:
                with backup.open("xb") as file:
                    file.write(original)
                    file.flush()
                    os.fsync(file.fileno())
            except FileExistsError:
                if digest(read_regular(backup)) != OLD_APP:
                    raise ValueError("The existing rollback file failed its checksum.") from None
        replace_asset(app, desired, info)
        try:
            check_asset(command, expected)
            if digest(read_regular(adapter)) != voice_checksum:
                raise ValueError("The voice adapter changed during installation.")
        except (OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt):
            replace_asset(app, original, info)
            check_asset(command, before)
            raise
    print(f"Served app.js SHA-256: {expected}")
    print(f"Voice adapter preserved: {voice_checksum}")
    print(f"Rollback copy: {backup}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rollback", action="store_true")
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise ValueError("Run as root on the authorized JARVIS server.")
    os.umask(0o077)
    live, command = creator_runtime()
    change(live, command, Path(__file__).resolve().parent, args.rollback)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        raise SystemExit(f"Primary microphone hotfix: {error}") from None
