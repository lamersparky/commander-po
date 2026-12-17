#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="$HOME/.local/lib/commander-po"
MANIFEST_DIR="$HOME/.mozilla/native-messaging-hosts"
HOST_NAME="com.domainoflamer.commander_po"
HOST_PATH="$INSTALL_DIR/commander_po_host.py"

mkdir -p "$INSTALL_DIR" "$MANIFEST_DIR"
install -m 0755 "$SOURCE_DIR/commander_po_host.py" "$HOST_PATH"

python3 - "$MANIFEST_DIR/$HOST_NAME.json" "$HOST_PATH" <<'PY'
import json
import sys
from pathlib import Path

manifest_path = Path(sys.argv[1])
host_path = str(Path(sys.argv[2]).resolve())
manifest = {
    "name": "com.domainoflamer.commander_po",
    "description": "Commander Po local shell command helper",
    "path": host_path,
    "type": "stdio",
    "allowed_extensions": ["commander-po@domainoflamer.local"],
}
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
manifest_path.chmod(0o644)
PY

printf '\nCommander Po native helper installed.\n'
printf 'Host: %s\n' "$HOST_PATH"
printf 'Manifest: %s\n' "$MANIFEST_DIR/$HOST_NAME.json"
printf '\nNext: load commander-po/manifest.json in Firefox at about:debugging#/runtime/this-firefox, then restart Firefox.\n'
