#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="${SCRIPT_DIR}/build"

cmake -S "${SCRIPT_DIR}" -B "${BUILD_DIR}" -DWHISPER_SDL2=ON
cmake --build "${BUILD_DIR}" --config Release -j

echo "Built ${BUILD_DIR}/bin/whisper-stream"
