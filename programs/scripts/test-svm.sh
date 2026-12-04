#!/usr/bin/env bash
# LiteSVM tests only, against the last `anchor build` output.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$PROGRAMS_DIR"
HOLYFAKE_SO="$CARGO_TARGET_DIR/deploy/holyfake.so" \
  cargo test --manifest-path tests/Cargo.toml -- --nocapture "$@"
