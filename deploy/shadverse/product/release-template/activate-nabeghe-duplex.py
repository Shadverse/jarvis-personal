#!/usr/bin/env python3
"""Catalog and quote preflight, then configure the already deployed Creator voice service."""
import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

UNIT = "jarvis-gc01.service"
SOURCE = "ed635c067010533919c1b5633523f424ecb25e81"
RUNTIME = Path("/opt/jarvis-gc02")
BASE = "https://nabegheapi.ir/v1"
MODEL = re.compile(r"[a-z0-9][a-z0-9_.-]{0,62}/[a-z0-9][a-z0-9_.-]{0,91}", re.I | re.ASCII)
VOICE = re.compile(r"[a-zA-Z0-9_.:-]{1,120}")
KEY = re.compile(r"sk-nabegheapi-[a-zA-Z0-9_-]{8,240}")
SPEECH = re.compile(r"speech|transcrib|voice|tts|stt|scribe|elevenlabs|whisper|صدا|گفتار|رونویس", re.I)


class ActivationError(RuntimeError):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def private(path, uid, limit):
    if not path.is_absolute():
        raise ActivationError("Use an absolute private file path.")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as file:
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != uid or info.st_mode & 0o077:
            raise ActivationError("Expected a private file owned by the JARVIS service user.")
        data = file.read(limit + 1)
        if len(data) > limit:
            raise ActivationError("Private file too large.")
        return data


def service():
    if os.geteuid():
        raise ActivationError("Run as root on the authorized JARVIS server.")
    pid = int(subprocess.check_output(["systemctl", "show", UNIT, "-p", "MainPID", "--value"], text=True))
    if pid < 1:
        raise ActivationError("The Creator service is inactive.")
    proc = Path("/proc") / str(pid)
    uid = proc.stat().st_uid
    args = os.fsdecode((proc / "cmdline").read_bytes()).split("\0")
    live, = (p for p in (RUNTIME, RUNTIME / "product") if str(p / "server.mjs") in args and p.resolve() == p)
    env = dict(item.split("=", 1) for item in os.fsdecode((proc / "environ").read_bytes()).split("\0") if "=" in item)
    state = Path(env["JARVIS_STATE"]).resolve(strict=True)
    info = state.stat()
    if (uid == 0 or not stat.S_ISDIR(info.st_mode) or info.st_uid != uid or info.st_mode & 0o077
            or state.is_relative_to(live) or env.get("JARVIS_CUSTOMER_ACCOUNT") or env.get("JARVIS_CUSTOMER_SOCKET")):
        raise ActivationError("Expected the existing private Creator service.")
    if json.loads((live / "dist/guide-version.json").read_bytes()).get("sourceCommit") != SOURCE:
        raise ActivationError("The running code directory does not match the approved source.")
    return uid, state, env


def request(key, path, body=None):
    opener = build_opener(ProxyHandler({}), NoRedirect())
    headers = {"Authorization": "Bearer " + key, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    try:
        with opener.open(Request(BASE + path, data=data, headers=headers), timeout=12) as res:
            raw = res.read(4_000_001)
            if len(raw) > 4_000_000:
                raise ActivationError(f"{path} returned too much data.")
            return json.loads(raw)
    except HTTPError as error:
        raise ActivationError(f"Nabeghe {path}: HTTP {error.code}.") from None
    except (URLError, TimeoutError, json.JSONDecodeError):
        raise ActivationError(f"Nabeghe {path}: connection or JSON response check failed.") from None


def entries(value, names, pattern, key, scalar_ids=True):
    """Project actual identifiers and account-reported metadata. Never print raw responses."""
    if isinstance(value, dict):
        for name in names:
            identifier = value.get(name)
            if isinstance(identifier, str) and pattern.fullmatch(identifier) and key not in identifier:
                fields = {}
                for field in ("name", "display_name", "description", "gender", "language", "languages", "accent",
                              "provider", "model", "model_id", "models", "type", "category", "capabilities"):
                    if field in value:
                        encoded = json.dumps(value[field], ensure_ascii=False)
                        if key not in encoded and len(encoded) <= 360:
                            fields[field] = value[field]
                yield identifier, fields
                break
        else:
            for field, nested in value.items():
                if isinstance(nested, (dict, list)):
                    yield from entries(nested, names, pattern, key, field in ("data", "models", "voices"))
    elif isinstance(value, list):
        for item in value:
            if scalar_ids and isinstance(item, str) and pattern.fullmatch(item) and key not in item:
                yield item, {}
            elif isinstance(item, dict):
                yield from entries(item, names, pattern, key, False)


def quote(key, path, body):
    result = request(key, path, body)
    amount = result.get("estimated_rial") if isinstance(result, dict) else None
    if (not isinstance(result, dict) or result.get("ok") is not True or type(amount) not in (int, float)
            or not 1 <= amount <= 1_000_000_000 or int(amount) != amount):
        raise ActivationError(f"Nabeghe {path}: expected ok=true with a positive whole IRR estimate.")
    return int(amount)


def write_private(path, data, uid):
    fd, scratch = tempfile.mkstemp(prefix=".voice-duplex-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
            os.fchown(file.fileno(), uid, -1)
        os.replace(scratch, path)
    finally:
        Path(scratch).unlink(missing_ok=True)


def healthy(env):
    port = int(env.get("PORT") or "3000")
    host = urlsplit(env.get("JARVIS_ORIGIN") or f"http://localhost:{port}").netloc
    args = ["curl", "--noproxy", "*", "--fail", "--silent", "--max-time", "2", "--header", "Host: " + host]
    socket = env.get("JARVIS_PRODUCT_SOCKET")
    url = f"http://127.0.0.1:{port}/api/guide"
    if socket:
        args += ["--unix-socket", socket]
        url = "http://localhost/api/guide"
    for _ in range(12):
        probe = subprocess.run([*args, url], capture_output=True, check=False)
        if probe.returncode == 0:
            try:
                if json.loads(probe.stdout).get("sourceCommit") == SOURCE:
                    return True
            except (TypeError, ValueError, AttributeError):
                pass
        time.sleep(1)
    return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key-file", type=Path, help="existing service-owned speech key; defaults to the current Nabeghe chat key file")
    args = parser.parse_args()
    os.umask(0o077)
    uid, state, env = service()
    key_path = args.key_file
    if key_path is None:
        key_path = Path(json.loads(private(state / "nabeghe-chat-local.json", uid, 8192))["keyFile"])
    key = private(key_path, uid, 1024).decode().strip()
    if not KEY.fullmatch(key):
        raise ActivationError("The deployed voice adapter does not accept this key format.")

    models = dict(entries(request(key, "/models"), ("id", "model_id"), MODEL, key))
    voices = dict(entries(request(key, "/audio/voices"), ("voice_id", "id"), VOICE, key))
    if not models or not voices:
        raise ActivationError("The account returned no parseable models or voice IDs. The service was left unmodified.")
    candidates = {name: fields for name, fields in models.items()
                  if SPEECH.search(name + " " + json.dumps(fields, ensure_ascii=False))}
    print("Account speech candidates (other catalog IDs can be entered if verified):")
    print(json.dumps(candidates or models, ensure_ascii=False, indent=2))
    print("Account voice IDs and optional vendor metadata; use provider preview to confirm Iranian Persian and timbre:")
    print(json.dumps(voices, ensure_ascii=False, indent=2))
    stt = input("Persian STT model ID from catalog: ").strip()
    tts = input("Persian TTS model ID from catalog: ").strip()
    voice = input("Reviewed Iranian Persian masculine voice ID: ").strip()
    if stt not in models or tts not in models or voice not in voices:
        raise ActivationError("Every selected identifier must be present in the authenticated catalogs.")
    stt_ceil = quote(key, "/audio/transcriptions/quote", {"model": stt, "duration": 12})
    tts_sample = quote(key, "/audio/speech/quote", {
        "model": tts, "voice": voice, "input": "سلام، من جارویس هستم. چطور می‌توانم کمکتان کنم؟",
    })
    print(f"Compatible quotes in IRR: 12-second STT {stt_ceil}, short TTS {tts_sample}. Actual debits may differ.")
    each = int(input("Approved local maximum per request (IRR): "))
    total = int(input("Approved cumulative local speech allocation (IRR): "))
    uri = (state / "gate.sqlite").as_uri() + "?mode=ro"
    with sqlite3.connect(uri, uri=True) as db:
        exists = db.execute("SELECT 1 FROM sqlite_schema WHERE name='voice_duplex_attempts'").fetchone()
        used = db.execute("SELECT COALESCE(SUM(reserved),0) FROM voice_duplex_attempts").fetchone()[0] if exists else 0
    if not max(stt_ceil, tts_sample) <= each <= total <= 1_000_000_000 or total - used < stt_ceil + tts_sample:
        raise ActivationError("Chosen local limits cannot cover both quotes and existing voice reservations.")
    policy = state / "voice-duplex.json"
    try:
        previous = private(policy, uid, 4096)
    except FileNotFoundError:
        previous = None
    payload = {"creatorApproved": True, "language": "fa", "keyFile": str(key_path), "sttModel": stt,
               "ttsModel": tts, "voice": voice, "maxRequestRial": each, "maxTotalRial": total}
    write_private(policy, json.dumps(payload).encode(), uid)
    try:
        subprocess.run(["systemctl", "restart", UNIT], check=True)
        if not healthy(env):
            raise ActivationError("Private ingress did not confirm the expected source after restart.")
    except (ActivationError, ValueError, OSError, subprocess.SubprocessError, KeyboardInterrupt):
        if previous is None:
            policy.unlink()
        else:
            write_private(policy, previous, uid)
        subprocess.run(["systemctl", "restart", UNIT], check=True)
        raise
    print("Creator-only voice is configured; no speech was generated. Reload JARVIS to begin the first real device turn.")


if __name__ == "__main__":
    try:
        main()
    except json.JSONDecodeError:
        raise SystemExit("A private configuration or catalog returned invalid JSON.") from None
    except ActivationError as error:
        raise SystemExit(str(error)) from None
    except (ValueError, KeyError, TypeError, OSError, sqlite3.Error, subprocess.SubprocessError, EOFError):
        raise SystemExit("Private configuration or service check failed.") from None
