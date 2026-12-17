#!/usr/bin/env bash
set -euo pipefail
rm -f "$HOME/.mozilla/native-messaging-hosts/com.domainoflamer.commander_po.json"
rm -rf "$HOME/.local/lib/commander-po"
printf 'Commander Po native helper removed. The Firefox extension must be removed separately.\n'
