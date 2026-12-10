#!/usr/bin/env python3
"""Run a command inside a Landlock sandbox. No root, no user namespaces, no extra packages: the kernel lets any process
restrict ITSELF (and everything it starts) to a list of folders and network ports, and the restriction can never be lifted.

  landlock-exec.py --ro /usr --ro /etc --rw ~/workstation --connect 80 --connect 443 --bind 8791 -- node app.mjs

--ro PATH      may be read and executed (a file or a folder with everything below it)
--rw PATH      may be read, written, created and deleted
--connect N    outgoing TCP connections only to port N (repeat). Any other TCP connect fails.
--bind N       may listen on TCP port N (repeat). Any other bind fails.
Everything not listed is invisible: the owner's ssh keys, tokens, home folder, the repo, other users' files.
Also (kernel 6.12+) abstract unix sockets and signals outside the sandbox are blocked.
UDP is not covered by Landlock (a known limit); the browser also has no secrets to send.
Exits 126 if the kernel cannot do this, so the caller never runs unsandboxed by accident.
"""
import ctypes, os, struct, sys

libc = ctypes.CDLL(None, use_errno=True)
SYS_CREATE, SYS_ADD, SYS_RESTRICT = 444, 445, 446
FS = dict(EXECUTE=1<<0, WRITE_FILE=1<<1, READ_FILE=1<<2, READ_DIR=1<<3, REMOVE_DIR=1<<4, REMOVE_FILE=1<<5, MAKE_CHAR=1<<6, MAKE_DIR=1<<7, MAKE_REG=1<<8, MAKE_SOCK=1<<9, MAKE_FIFO=1<<10, MAKE_BLOCK=1<<11, MAKE_SYM=1<<12, REFER=1<<13, TRUNCATE=1<<14, IOCTL_DEV=1<<15)
NET_BIND, NET_CONNECT = 1<<0, 1<<1
SCOPE_UNIX, SCOPE_SIGNAL = 1<<0, 1<<1

def die(msg, code=126):
    sys.stderr.write(f"landlock-exec: {msg}\n"); sys.exit(code)

def main(argv):
    ro, rw, conn, bind, cmd = [], [], [], [], None
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--': cmd = argv[i+1:]; break
        if a in ('--ro', '--rw', '--connect', '--bind') and i + 1 < len(argv):
            v = argv[i+1]; i += 2
            if a == '--ro': ro.append(os.path.expanduser(v))
            elif a == '--rw': rw.append(os.path.expanduser(v))
            elif a == '--connect': conn.append(int(v))
            else: bind.append(int(v))
        else: die(f"unknown argument {a}", 2)
    if not cmd: die("no command", 2)
    abi = libc.syscall(SYS_CREATE, None, 0, 1)
    if abi < 1: die("this kernel has no Landlock")
    fs_all = 0
    names = list(FS)
    top = {1: 12, 2: 13, 3: 14, 4: 14, 5: 15}.get(abi, 15)
    for n, bit in FS.items():
        if bit.bit_length() - 1 <= top: fs_all |= bit
    net_all = (NET_BIND | NET_CONNECT) if abi >= 4 else 0
    scoped = (SCOPE_UNIX | SCOPE_SIGNAL) if abi >= 6 else 0
    if not net_all: die("this kernel's Landlock cannot restrict network ports (need ABI 4+)")
    attr = (ctypes.c_uint64 * 3)(fs_all, net_all, scoped)
    fd = libc.syscall(SYS_CREATE, ctypes.byref(attr), ctypes.sizeof(attr), 0)
    if fd < 0: die(f"create ruleset failed (errno {ctypes.get_errno()})")
    read_exec = FS['EXECUTE'] | FS['READ_FILE'] | FS['READ_DIR']
    write = fs_all & ~read_exec  # everything else (write, create, delete, rename, truncate, ioctl)
    def add_path(p, access):
        try: pfd = os.open(p, os.O_PATH | os.O_CLOEXEC)
        except OSError: return  # missing paths are simply not allowed
        is_dir = os.path.isdir(p)
        acc = access if is_dir else access & (FS['EXECUTE'] | FS['READ_FILE'] | FS['WRITE_FILE'] | FS['TRUNCATE'] | FS['IOCTL_DEV'])
        rule = ctypes.create_string_buffer(struct.pack('<Qi', acc, pfd), 12)
        if libc.syscall(SYS_ADD, fd, 1, rule, 0) != 0: die(f"cannot allow {p} (errno {ctypes.get_errno()})")
        os.close(pfd)
    for p in ro: add_path(p, read_exec)
    for p in rw: add_path(p, read_exec | write)
    net_rule = lambda acc, port: ctypes.create_string_buffer(struct.pack('<QQ', acc, port), 16)
    for port in conn:
        if libc.syscall(SYS_ADD, fd, 2, net_rule(NET_CONNECT, port), 0) != 0: die(f"cannot allow connect {port}")
    for port in bind:
        if libc.syscall(SYS_ADD, fd, 2, net_rule(NET_BIND, port), 0) != 0: die(f"cannot allow bind {port}")
    if libc.prctl(38, 1, 0, 0, 0) != 0: die("no_new_privs failed")
    if libc.syscall(SYS_RESTRICT, fd, 0) != 0: die(f"restrict_self failed (errno {ctypes.get_errno()})")
    os.close(fd)
    try: os.execvp(cmd[0], cmd)
    except OSError as e: die(f"cannot run {cmd[0]}: {e}", 127)

if __name__ == '__main__': main(sys.argv[1:])
