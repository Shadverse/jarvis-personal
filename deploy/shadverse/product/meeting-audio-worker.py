"""Bounded validation of the WebM/Opus subset emitted by MediaRecorder."""
import ctypes as c
import errno
import json
import os
import resource
import socket
import struct
import sys

MAX_INPUT = 8 * 1024 * 1024
MAX_MS = 900_000
MAX_PACKETS = 50_000
MAX_CLUSTERS = 1024
MAX_SEGMENTS = 512
EBML, SEGMENT, CLUSTER = 0x1A45DFA3, 0x18538067, 0x1F43B675
INFO, TRACKS, VOID = 0x1549A966, 0x1654AE6B, 0xEC


class Invalid(ValueError):
    pass


class Incomplete(Invalid):
    pass


def confined():
    libc = c.CDLL("libc.so.6", use_errno=True)
    seccomp = c.CDLL("libseccomp.so.2")
    seccomp.seccomp_init.argtypes = [c.c_uint32]
    seccomp.seccomp_init.restype = c.c_void_p
    seccomp.seccomp_syscall_resolve_name.argtypes = [c.c_char_p]
    seccomp.seccomp_rule_add.argtypes = [c.c_void_p, c.c_uint32, c.c_int, c.c_uint]
    seccomp.seccomp_load.argtypes = [c.c_void_p]
    seccomp.seccomp_release.argtypes = [c.c_void_p]
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_AS, (160 << 20, 160 << 20))
    resource.setrlimit(resource.RLIMIT_CPU, (4, 5))
    resource.setrlimit(resource.RLIMIT_NPROC, (0, 0))
    resource.setrlimit(resource.RLIMIT_NOFILE, (3, 3))
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise RuntimeError("isolation")
    policy = seccomp.seccomp_init(0x00050000 | errno.EPERM)
    if not policy:
        raise RuntimeError("isolation")
    try:
        for name in (
            "read", "write", "close", "exit", "exit_group", "brk", "mmap", "mprotect",
            "mremap", "munmap", "madvise", "futex", "clock_gettime", "rt_sigreturn",
        ):
            number = seccomp.seccomp_syscall_resolve_name(name.encode())
            if number < 0 or seccomp.seccomp_rule_add(policy, 0x7FFF0000, number, 0):
                raise RuntimeError("isolation")
        if seccomp.seccomp_load(policy) != 0:
            raise RuntimeError("isolation")
    finally:
        seccomp.seccomp_release(policy)


def probe():
    # Check actual denial after loading the filter, not just dependency presence.
    for operation in (lambda: os.open("/dev/null", os.O_RDONLY), socket.socket, os.fork):
        try:
            operation()
        except PermissionError:
            continue
        raise RuntimeError("isolation")
    return {"status": "ready"}


def read_input():
    chunks = bytearray()
    while len(chunks) <= MAX_INPUT:
        part = os.read(0, min(65536, MAX_INPUT + 1 - len(chunks)))
        if not part:
            return bytes(chunks)
        chunks.extend(part)
    raise Invalid("size")


def vint(data, pos, end, identifier=False):
    if pos >= end:
        raise Incomplete()
    first = data[pos]
    length = 9 - first.bit_length()
    if length > (4 if identifier else 8) or not first:
        raise Invalid("integer")
    if pos + length > end:
        raise Incomplete()
    value = int.from_bytes(data[pos:pos + length], "big")
    if identifier:
        return value, pos + length
    mask = (1 << (length * 7)) - 1
    value &= mask
    return (None if value == mask else value), pos + length


def element(data, pos, end):
    tag, pos = vint(data, pos, end, True)
    size, pos = vint(data, pos, end)
    return tag, pos, None if size is None else pos + size


def children(data, begin, end):
    count = 0
    while begin < end:
        try:
            tag, start, finish = element(data, begin, end)
        except Incomplete as error:
            raise Invalid("nested header") from error
        count += 1
        if finish is None or finish > end or count > 1024:
            raise Invalid("element")
        yield tag, data[start:finish]
        begin = finish


def fields(data):
    result = {}
    for tag, raw in children(data, 0, len(data)):
        if tag == VOID:
            continue
        if tag in result:
            raise Invalid("duplicate")
        result[tag] = raw
    return result


def integer(raw):
    if not 1 <= len(raw) <= 8:
        raise Invalid("integer")
    return int.from_bytes(raw, "big")


def track(raw):
    rows = [payload for tag, payload in children(raw, 0, len(raw)) if tag != VOID]
    if len(rows) != 1 or any(tag not in (0xAE, VOID) for tag, _ in children(raw, 0, len(raw))):
        raise Invalid("track")
    config = fields(rows[0])
    if (integer(config.get(0x83, b"")) != 2 or config.get(0x86) != b"A_OPUS"
            or any(key in config for key in (0xE0, 0x6D80))):
        raise Invalid("codec")
    audio = fields(config.get(0xE1, b""))
    frequency = audio.get(0xB5, b"")
    if len(frequency) not in (4, 8) or struct.unpack(">f" if len(frequency) == 4 else ">d", frequency)[0] != 48000:
        raise Invalid("rate")
    channels = integer(audio.get(0x9F, b"\1"))
    head = config.get(0x63A2, b"")
    if (channels not in (1, 2) or len(head) != 19 or head[:8] != b"OpusHead" or
            head[8] != 1 or head[9] != channels or head[18] != 0 or
            int.from_bytes(head[12:16], "little") not in (0, 48000)):
        raise Invalid("opus header")
    return integer(config.get(0xD7, b"")), channels


class Stream:
    def __init__(self, opus, config):
        self.opus = opus
        self.number, self.channels = config
        error = c.c_int()
        self.decoder = opus.opus_decoder_create(48000, self.channels, c.byref(error))
        if not self.decoder or error.value:
            raise Invalid("decoder")
        self.pcm = (c.c_int16 * (5760 * self.channels))()
        self.packets = self.segments = self.samples = 0
        self.last = self.end = None

    def block(self, raw, base):
        number, body = vint(raw, 0, len(raw))
        if number != self.number or len(raw) - body < 4 or raw[body + 2] & 6:
            raise Invalid("block or lacing")
        stamp = base + int.from_bytes(raw[body:body + 2], "big", signed=True)
        packet = raw[body + 3:]
        if not 1 <= len(packet) <= 8192 or stamp < 0 or self.packets >= MAX_PACKETS:
            raise Invalid("packet")
        if self.last is not None and (stamp <= self.last or stamp * 48 < self.end - 480):
            raise Invalid("ordering")
        decoded = self.opus.opus_decode(self.decoder, packet, len(packet), self.pcm, 5760, 0)
        if not 0 < decoded <= 5760:
            raise Invalid("decode")
        if self.end is None or stamp * 48 > self.end + 80 * 48:
            self.segments += 1
        self.samples += decoded
        self.packets += 1
        self.last, self.end = stamp, stamp * 48 + decoded
        if self.end > MAX_MS * 48 or self.samples > MAX_MS * 48 or self.segments > MAX_SEGMENTS:
            raise Invalid("duration or segments")


def validate(opus, data, interrupted):
    end = len(data)
    tag, start, pos = element(data, 0, end)
    if tag != EBML or pos is None or pos > end or pos - start > 1024:
        raise Invalid("header")
    header = fields(data[start:pos])
    if header.get(0x4282) != b"webm" or integer(header.get(0x4285, b"\1")) > 2:
        raise Invalid("container")
    tag, pos, segment_end = element(data, pos, end)
    if tag != SEGMENT or (segment_end is not None and segment_end < end):
        raise Invalid("segment")
    truncated = segment_end is not None and segment_end > end
    config = stream = None
    cluster_count = top_count = 0
    previous = -1
    info_seen = False
    top = {INFO, TRACKS, CLUSTER, 0x114D9B74, 0x1C53BB6B, 0x1254C367, VOID}
    try:
        while pos < end:
            top_count += 1
            if top_count > 2048:
                raise Invalid("segment elements")
            tag, start, finish = element(data, pos, end)
            if tag not in top or (finish is None and tag != CLUSTER):
                raise Invalid("segment element")
            if tag == CLUSTER:
                if not config or not info_seen or cluster_count >= MAX_CLUSTERS:
                    raise Invalid("cluster")
                cluster_count += 1
                if stream is None:
                    stream = Stream(opus, config)
                limit = end if finish is None else min(end, finish)
                base = None
                pos = start
                while pos < limit:
                    try:
                        item, payload, next_pos = element(data, pos, limit)
                    except Incomplete as error:
                        if finish is not None and finish <= end:
                            raise Invalid("cluster header") from error
                        raise
                    if finish is None and item in top and item != VOID:
                        break
                    if next_pos is None or (finish is not None and next_pos > finish):
                        raise Invalid("cluster boundary")
                    if next_pos > limit:
                        raise Incomplete()
                    raw = data[payload:next_pos]
                    if item == 0xE7 and base is None:
                        base = integer(raw)
                        if not previous < base <= MAX_MS:
                            raise Invalid("cluster timestamp")
                        previous = base
                    elif item in (0xA3, 0xA0) and base is not None:
                        if item == 0xA0:
                            group = fields(raw)
                            if 0xA1 not in group or set(group) - {0xA1, 0x9B, 0x75A2}:
                                raise Invalid("block group")
                            raw = group[0xA1]
                        stream.block(raw, base)
                    elif item not in (VOID, 0xA7, 0xAB, 0xBF):
                        raise Invalid("cluster element")
                    pos = next_pos
                if base is None:
                    raise Incomplete()
                if finish is not None and finish > end:
                    raise Incomplete()
            else:
                if finish > end:
                    raise Incomplete()
                if tag == INFO:
                    if info_seen or cluster_count or integer(fields(data[start:finish]).get(0x2AD7B1, b"\x0fB@")) != 1_000_000:
                        raise Invalid("time scale")
                    info_seen = True
                if tag == TRACKS:
                    if config or cluster_count:
                        raise Invalid("tracks")
                    config = track(data[start:finish])
                pos = finish
    except Incomplete:
        truncated = True
    finally:
        if stream:
            opus.opus_decoder_destroy(stream.decoder)
    if not stream or not stream.packets or (truncated and not interrupted):
        raise Invalid("incomplete")
    return {
        "status": "recoverable_prefix" if interrupted else "complete",
        "codec": "opus", "sampleRate": 48000, "channels": stream.channels,
        "durationMs": (stream.end + 47) // 48, "decodedSamples": stream.samples,
        "packets": stream.packets, "segments": stream.segments, "clusters": cluster_count,
    }


def main():
    mode = sys.argv[1]
    opus = c.CDLL("libopus.so.0")
    opus.opus_decoder_create.argtypes = [c.c_int32, c.c_int, c.POINTER(c.c_int)]
    opus.opus_decoder_create.restype = c.c_void_p
    opus.opus_decoder_destroy.argtypes = [c.c_void_p]
    opus.opus_decode.argtypes = [c.c_void_p, c.c_char_p, c.c_int, c.POINTER(c.c_int16), c.c_int, c.c_int]
    confined()
    if mode == "probe":
        return probe()
    if mode not in ("complete", "interrupted"):
        raise RuntimeError("mode")
    return validate(opus, read_input(), mode == "interrupted")


try:
    outcome = main()
except Invalid:
    outcome = {"status": "invalid"}
except Exception:
    outcome = {"status": "unavailable"}
os.write(1, json.dumps(outcome, separators=(",", ":")).encode())
