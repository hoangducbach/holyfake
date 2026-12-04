#!/usr/bin/env bash
# LMSR fixed-point tests against the BigInt reference. Host build only, no SBF.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$PROGRAMS_DIR"
cargo test -p holyfake --test lmsr -- --nocapture "$@"
