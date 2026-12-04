#!/usr/bin/env bash
# Everything: math tests, SBF build + IDL, then the LiteSVM tests against the
# freshly built holyfake.so. Extra arguments go to the LiteSVM cargo test.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$PROGRAMS_DIR"
cargo test -p holyfake --test lmsr
anchor build
HOLYFAKE_SO="$CARGO_TARGET_DIR/deploy/holyfake.so" \
  cargo test --manifest-path tests/Cargo.toml -- --nocapture "$@"
