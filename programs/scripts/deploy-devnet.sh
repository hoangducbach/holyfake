#!/usr/bin/env bash
# Deploys (or upgrades) the built program on devnet with the upgradeable loader v3.
#
#   deploy-devnet.sh <admin keypair file> [program keypair file]
#
# The admin key pays and becomes (or must already be) the upgrade authority; admin_init_config
# requires the upgrade authority to sign. The program keypair defaults to the one `anchor build`
# uses, so the program lands at 2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW. Key files are passed
# by path; nothing here prints key material. Do not use program-v4 or --final (SEC-10).
set -euo pipefail
source "$(dirname "$0")/env.sh"

ADMIN="${1:?usage: deploy-devnet.sh <admin keypair file> [program keypair file]}"
PROGRAM_KEYPAIR="${2:-$CARGO_TARGET_DIR/deploy/holyfake-keypair.json}"
SO="$CARGO_TARGET_DIR/deploy/holyfake.so"
URL=https://api.devnet.solana.com

[ -f "$SO" ] || { echo "missing $SO: run build.sh first" >&2; exit 1; }
[ -f "$ADMIN" ] || { echo "missing admin keypair file $ADMIN" >&2; exit 1; }
[ -f "$PROGRAM_KEYPAIR" ] || { echo "missing program keypair file $PROGRAM_KEYPAIR" >&2; exit 1; }

echo "program   $(solana-keygen pubkey "$PROGRAM_KEYPAIR")"
echo "authority $(solana-keygen pubkey "$ADMIN")"
echo "balance   $(solana balance "$ADMIN" --url "$URL")"

solana program deploy "$SO" \
  --program-id "$PROGRAM_KEYPAIR" \
  --keypair "$ADMIN" \
  --upgrade-authority "$ADMIN" \
  --url "$URL"

solana program show "$(solana-keygen pubkey "$PROGRAM_KEYPAIR")" --keypair "$ADMIN" --url "$URL"
