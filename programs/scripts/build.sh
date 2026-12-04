#!/usr/bin/env bash
# Builds the SBF program and the IDL. Output lands in $CARGO_TARGET_DIR
# (default /home/bach/holyfake-target): deploy/holyfake.so, idl/holyfake.json.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$PROGRAMS_DIR"
anchor build "$@"
ls -l "$CARGO_TARGET_DIR/deploy" "$CARGO_TARGET_DIR/idl" 2>/dev/null || ls -l target/deploy target/idl
