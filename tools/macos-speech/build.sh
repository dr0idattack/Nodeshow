#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT="$SCRIPT_DIR/macos-speech-listener"

swiftc -O -framework AVFoundation -framework Speech "$SCRIPT_DIR/MacSpeechListener.swift" -o "$OUTPUT"
chmod +x "$OUTPUT"

printf "Built %s\n" "$OUTPUT"
