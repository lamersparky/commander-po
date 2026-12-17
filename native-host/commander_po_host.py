#!/usr/bin/env python3
"""Commander Po Firefox native host. Uses only the Python standard library."""

from __future__ import annotations

import json
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

MAX_MESSAGE = 1_000_000
MAX_COMMAND = 16_000
MAX_OUTPUT = 32_000
TIMEOUT_SECONDS = 60


def read_exact(stream: Any, size: int) -> bytes:
    chunks = bytearray()
    while len(chunks) < size:
        part = stream.read(size - len(chunks))
        if not part:
            raise EOFError("Unexpected end of native messaging input")
        chunks.extend(part)
    return bytes(chunks)


def read_message() -> dict[str, Any] | None:
    first = sys.stdin.buffer.read(1)
    if not first:
        return None
    header = first + read_exact(sys.stdin.buffer, 3)
    length = struct.unpack("<I", header)[0]
    if length > MAX_MESSAGE:
        raise ValueError("Incoming message exceeds the size limit")
    payload = read_exact(sys.stdin.buffer, length)
    value = json.loads(payload.decode("utf-8"))
    if not isinstance(value, dict):
        raise ValueError("Native message must be a JSON object")
    return value


def send_message(value: dict[str, Any]) -> None:
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(payload)))
    sys.stdout.buffer.write(payload)
    sys.stdout.buffer.flush()


def clip_output(value: str) -> tuple[str, bool]:
    if len(value) <= MAX_OUTPUT:
        return value, False
    return value[:MAX_OUTPUT] + "\n...[output truncated by Commander Po]", True


def execute(command: str) -> dict[str, Any]:
    if not command.strip():
        return {"ok": False, "error": "Refusing to execute an empty command."}
    if len(command) > MAX_COMMAND:
        return {"ok": False, "error": "Command exceeds the 16,000-character limit."}
    if "\x00" in command:
        return {"ok": False, "error": "Command contains a null byte."}

    started = time.monotonic()
    try:
        completed = subprocess.run(
            ["/bin/bash", "-lc", command],
            cwd=str(Path.home()),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=TIMEOUT_SECONDS,
            check=False,
        )
        stdout, out_cut = clip_output(completed.stdout or "")
        stderr, err_cut = clip_output(completed.stderr or "")
        return {
            "ok": True,
            "returncode": completed.returncode,
            "stdout": stdout,
            "stderr": stderr,
            "truncated": out_cut or err_cut,
            "timed_out": False,
            "duration_ms": round((time.monotonic() - started) * 1000),
        }
    except subprocess.TimeoutExpired as exc:
        stdout_raw = exc.stdout or ""
        stderr_raw = exc.stderr or ""
        if isinstance(stdout_raw, bytes):
            stdout_raw = stdout_raw.decode("utf-8", errors="replace")
        if isinstance(stderr_raw, bytes):
            stderr_raw = stderr_raw.decode("utf-8", errors="replace")
        stdout, out_cut = clip_output(stdout_raw)
        stderr, err_cut = clip_output(stderr_raw)
        return {
            "ok": True,
            "returncode": 124,
            "stdout": stdout,
            "stderr": stderr,
            "truncated": out_cut or err_cut,
            "timed_out": True,
            "duration_ms": round((time.monotonic() - started) * 1000),
        }
    except OSError as exc:
        return {"ok": False, "error": f"Could not start /bin/bash: {exc}"}


def main() -> int:
    while True:
        try:
            message = read_message()
            if message is None:
                return 0
            action = message.get("action")
            if action == "ping":
                send_message({"ok": True, "name": "Commander Po", "version": "1.2.9"})
            elif action == "execute":
                command = message.get("command")
                if not isinstance(command, str):
                    send_message({"ok": False, "error": "Command must be a string."})
                else:
                    send_message(execute(command))
            else:
                send_message({"ok": False, "error": "Unsupported native-host action."})
        except EOFError:
            return 0
        except Exception as exc:  # Keep protocol stdout clean; diagnostics go to stderr.
            print(f"Commander Po native host error: {exc}", file=sys.stderr)
            try:
                send_message({"ok": False, "error": str(exc)})
            except Exception:
                return 1


if __name__ == "__main__":
    raise SystemExit(main())
