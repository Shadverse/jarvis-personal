"""Apply an inheritable Linux network deny policy before launching a fixed worker."""
import ctypes
import errno
import os
import sys

BINARIES = {"/usr/bin/ffmpeg", "/usr/bin/tesseract", "/usr/bin/pdftoppm"}

if len(sys.argv) < 2 or sys.argv[1] not in BINARIES:
    sys.exit(125)

libc = ctypes.CDLL(None)
seccomp = ctypes.CDLL("libseccomp.so.2")
seccomp.seccomp_init.argtypes = [ctypes.c_uint32]
seccomp.seccomp_init.restype = ctypes.c_void_p
seccomp.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
seccomp.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
seccomp.seccomp_load.argtypes = [ctypes.c_void_p]
seccomp.seccomp_release.argtypes = [ctypes.c_void_p]

if libc.prctl(38, 1, 0, 0, 0):  # PR_SET_NO_NEW_PRIVS
    sys.exit(125)
policy = seccomp.seccomp_init(0x7FFF0000)  # SCMP_ACT_ALLOW
if not policy:
    sys.exit(125)
try:
    for name in (b"socket", b"socketpair", b"connect", b"accept", b"accept4",
                 b"socketcall", b"io_uring_setup", b"ptrace", b"process_vm_readv",
                 b"process_vm_writev", b"pidfd_getfd"):
        number = seccomp.seccomp_syscall_resolve_name(name)
        if number != -1 and seccomp.seccomp_rule_add(policy, 0x00050000 | errno.EPERM, number, 0):
            sys.exit(125)
    if seccomp.seccomp_load(policy):
        sys.exit(125)
finally:
    seccomp.seccomp_release(policy)
os.execv(sys.argv[1], sys.argv[1:])
