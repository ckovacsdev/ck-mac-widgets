#!/bin/bash
# Sets up the widget. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f config.json ]; then
  cp config.example.json config.json
  echo "Created config.json. Put your usernames in it, then run ./setup.sh again."
  exit 0
fi

widgets="$HOME/Library/Application Support/Übersicht/widgets"
link="$widgets/coding-widget"
mkdir -p "$widgets"
if [ -e "$link" ] && [ ! -L "$link" ]; then
  echo "$link already exists and is not a link. Move it, then run this again." >&2
  exit 1
fi
ln -sfn "$PWD" "$link"

echo "Building the Mission Control helper..."
if ! swiftc -O lib/mission-control-watch.swift -o lib/mission-control-watch; then
  echo "Skipped: the widget will stay visible in Mission Control. Install Apple's tools with: xcode-select --install" >&2
fi

echo "Fetching data..."
/usr/bin/python3 lib/fetch.py --force | /usr/bin/python3 -c '
import json, sys
for name, source in json.load(sys.stdin).items():
    print("  %s: %s" % (name, source["error"] or "ok"))'

open -a "Übersicht" || echo "Install Übersicht first: brew install --cask ubersicht"
