#!/usr/bin/env python3
"""Activate the confirmed Saeed voice after a quote-only compatibility check."""
import argparse
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import tempfile
import time
from uuid import uuid4
import wave
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

UNIT = "jarvis-gc01.service"
SOURCE = "ed635c067010533919c1b5633523f424ecb25e81"
RUNTIME = Path("/opt/jarvis-gc02")
BASE = "https://nabegheapi.ir/v1"
STT, TTS, VOICE = "nabeghe/transcribe", "nabeghe/voice", "tmjwTYKW6oHk6qNRE4fA"
KEY = re.compile(r"sk-nabegheapi-[a-zA-Z0-9_-]{8,240}")
BASE_ADAPTER = "5c356132381920a5d6bd43ff90a03b5ca7418dcdb730350035da9cbd17bb897c"
PATCH_ADAPTER = "e2441d473eef04de4cb96460460e08406b1d89ade001ca042cc22efacd3de97c"
STT_QUOTE, TTS_QUOTE = "/audio/transcriptions/quote", "/audio/speech/quote"
SECONDS = {"duration", "duration_seconds", "duration_sec", "audio_duration_seconds", "audio_seconds", "seconds"}
FIELDS = SECONDS | {"model", "file", "language_code", "input", "voice"}
DEFAULT_QUOTE = {"transport": "json", "secondsField": "duration", "language": False}
MISSING = {"missing", "value_error.missing", "missing_required_parameter", "field_required", "required"}
SAFE_TYPES = MISSING | {"extra_forbidden", "invalid_request_error", "validation_error",
                        "int_type", "int_parsing", "greater_than", "greater_than_equal", "less_than_equal"}

class ActivationError(RuntimeError):
    pass


def validation_details(raw):
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeError):
        return []
    if not isinstance(body, dict):
        return []
    error = body.get("error")
    rows = body.get("detail")
    if isinstance(rows, str):
        rows = [{"msg": rows}]
    if not isinstance(rows, list) and isinstance(error, dict):
        rows = error.get("details")
        if not isinstance(rows, list):
            rows = [error]
    if not isinstance(rows, list):
        return []
    details = []
    for row in rows[:8]:
        if not isinstance(row, dict):
            continue
        location = row.get("loc")
        location = location[:6] if isinstance(location, list) else [row.get("param")]
        clean = [field if isinstance(field, str) and field in FIELDS | {"body", "query", "form"}
                 else "<redacted>" for field in location if field is not None]
        kind = row.get("type") or row.get("code")
        kind = kind if isinstance(kind, str) and kind in SAFE_TYPES else "<unclassified>"
        message = row.get("msg") or row.get("message")
        if kind not in MISSING and isinstance(message, str) and len(message) <= 500:
            words = message.strip().lower().replace(chr(34), "").replace(chr(39), "").rstrip(".!")
            if words == "field required":
                kind = "missing"
            else:
                for field in FIELDS:
                    if re.fullmatch(rf"(?:missing (?:required )?(?:field |parameter )?{field}|{field} (?:is )?required)", words):
                        if not clean:
                            clean = [field]
                        kind = "missing"
                        break
        details.append((clean, kind))
    return details


class QuoteError(ActivationError):
    def __init__(self, path, status, details):
        self.status = status
        self.details = details
        super().__init__(f"Nabeghe {path}: HTTP {status}. Validation: " +
                         (json.dumps([{"fields": fields, "type": kind} for fields, kind in details])
                          if details else "no safe structured fields in response"))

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
    return uid, state, live, env


def request(key, path, body=None):
    opener = build_opener(ProxyHandler({}), NoRedirect())
    headers = {"Authorization": "Bearer " + key, "Accept": "application/json"}
    data = None
    if isinstance(body, tuple):
        data, headers["Content-Type"] = body
    elif body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    try:
        with opener.open(Request(BASE + path, data=data, headers=headers), timeout=12) as res:
            raw = res.read(4_000_001)
            if len(raw) > 4_000_000:
                raise ActivationError(f"{path} returned too much data.")
            return json.loads(raw)
    except HTTPError as error:
        with error:
            raw = error.read(8193) if error.code == 422 else b""
        details = validation_details(raw) if raw and len(raw) <= 8192 else []
        raise QuoteError(path, error.code, details) from None
    except (URLError, TimeoutError, json.JSONDecodeError):
        raise ActivationError(f"Nabeghe {path}: connection or JSON response check failed.") from None


def revised_quote(details):
    required = [location for location, kind in details if location and kind in MISSING]
    if any("query" in location for location in required):
        return None
    missing = {location[-1] for location in required}
    upload = "file" in missing
    if upload:
        missing.discard("model")
    if not missing or missing - (SECONDS | {"file", "language_code"}):
        return None
    seconds = missing & SECONDS
    if len(seconds) > 1:
        return None
    updated = {"transport": "file" if upload else "json",
               "secondsField": next(iter(seconds), None if upload else "duration"),
               "language": "language_code" in missing}
    return updated if updated != DEFAULT_QUOTE else None


def stt_quote_body(settings):
    fields = {"model": STT}
    if settings["secondsField"]:
        fields[settings["secondsField"]] = 12
    if settings["language"]:
        fields["language_code"] = "fa"
    if settings["transport"] == "json":
        return fields
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as file:
        file.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        file.writeframes(bytes(12 * 32_000))
    boundary = uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
             for name, value in fields.items()]
    parts += [f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="turn.wav"\r\n'
              'Content-Type: audio/wav\r\n\r\n'.encode(), buffer.getvalue(), f"\r\n--{boundary}--\r\n".encode()]
    return b"".join(parts), "multipart/form-data; boundary=" + boundary


def compatible_stt_quote(key):
    try:
        return quote(key, STT_QUOTE, stt_quote_body(DEFAULT_QUOTE)), DEFAULT_QUOTE
    except QuoteError as error:
        settings = revised_quote(error.details) if error.status == 422 else None
        if settings is None:
            raise
        print(error)
        print("Checking the request indicated by the validation fields. Only the free quote endpoint is called.")
        return quote(key, STT_QUOTE, stt_quote_body(settings)), settings


def quote(key, path, body):
    result = request(key, path, body)
    amount = result.get("estimated_rial") if isinstance(result, dict) else None
    if (not isinstance(result, dict) or result.get("ok") is not True or type(amount) not in (int, float)
            or not 1 <= amount <= 1_000_000_000 or int(amount) != amount):
        raise ActivationError(f"Nabeghe {path}: expected ok=true with a positive whole IRR estimate.")
    return int(amount)


def write_private(path, data, uid, mode=0o600, gid=-1):
    fd, scratch = tempfile.mkstemp(prefix=".voice-duplex-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
            os.fchown(file.fileno(), uid, gid)
            os.fchmod(file.fileno(), mode)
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
    parser.add_argument("--check-only", action="store_true", help="check the two quotes without touching configuration or service")
    args = parser.parse_args()
    os.umask(0o077)
    uid, state, live, env = service()
    key_path = args.key_file
    if key_path is None:
        key_path = Path(json.loads(private(state / "nabeghe-chat-local.json", uid, 8192))["keyFile"])
    key = private(key_path, uid, 1024).decode().strip()
    if not KEY.fullmatch(key):
        raise ActivationError("The deployed voice adapter does not accept this key format.")

    stt_ceil, settings = compatible_stt_quote(key)
    tts_sample = quote(key, TTS_QUOTE, {
        "model": TTS, "voice": VOICE, "input": "سلام، من جارویس هستم. چطور می‌توانم کمکتان کنم؟",
    })
    print(f"Saeed (fa-standard), compatible quotes in IRR: 12-second STT {stt_ceil}, short TTS {tts_sample}. Actual debits may differ.")
    if args.check_only:
        return
    adapter = live / "duplex-voice.mjs"
    original = patched = adapter_info = None
    if settings != DEFAULT_QUOTE:
        candidate = Path(__file__).with_name("duplex-voice.mjs").read_bytes()
        if sha256(candidate).hexdigest() != PATCH_ADAPTER:
            raise ActivationError("The adjacent runtime hotfix failed its checksum.")
        adapter_info = adapter.lstat()
        if not stat.S_ISREG(adapter_info.st_mode):
            raise ActivationError("Expected the existing regular duplex runtime module.")
        current = adapter.read_bytes()
        fingerprint = sha256(current).hexdigest()
        if fingerprint == BASE_ADAPTER:
            original, patched = current, candidate
        elif fingerprint != PATCH_ADAPTER:
            raise ActivationError("Installed duplex module does not match the reviewed base or hotfix.")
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
    payload = {"creatorApproved": True, "language": "fa", "keyFile": str(key_path), "sttModel": STT,
               "ttsModel": TTS, "voice": VOICE, "maxRequestRial": each, "maxTotalRial": total}
    if settings != DEFAULT_QUOTE:
        payload["sttQuote"] = settings
    adapter_changed = policy_changed = False
    try:
        if patched is not None:
            write_private(adapter, patched, adapter_info.st_uid, stat.S_IMODE(adapter_info.st_mode), adapter_info.st_gid)
            adapter_changed = True
        write_private(policy, json.dumps(payload).encode(), uid)
        policy_changed = True
        subprocess.run(["systemctl", "restart", UNIT], check=True)
        if not healthy(env):
            raise ActivationError("Private ingress did not confirm the expected source after restart.")
    except (ActivationError, ValueError, OSError, subprocess.SubprocessError, KeyboardInterrupt):
        if adapter_changed:
            write_private(adapter, original, adapter_info.st_uid, stat.S_IMODE(adapter_info.st_mode), adapter_info.st_gid)
        if policy_changed:
            if previous is None:
                policy.unlink()
            else:
                write_private(policy, previous, uid)
            subprocess.run(["systemctl", "restart", UNIT], check=True)
        raise
    if adapter_changed:
        print("Updated only duplex-voice.mjs. The deployed base source marker is unchanged.")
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
