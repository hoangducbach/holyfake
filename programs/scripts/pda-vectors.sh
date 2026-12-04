#!/usr/bin/env bash
# Prints the program's PDAs for fixed inputs with the Solana CLI, an implementation independent of
# the TypeScript client. packages/client/src/pda.test.ts checks its derivations against these values.
set -euo pipefail
source "$(dirname "$0")/env.sh"

PROGRAM=2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW
TOKEN=So11111111111111111111111111111111111111112
OPEN_TS=1796400000
K_BPS=2500
DURATION=3600

pda() { solana find-program-derived-address "$PROGRAM" "$@" | head -1 | awk '{print $1}'; }

CONFIG=$(pda string:config:)
FEES=$(pda string:fees:)
MARKET=$(pda string:market: pubkey:$TOKEN i64le:$OPEN_TS u16le:$K_BPS u32le:$DURATION)
echo "config $CONFIG"
echo "fees   $FEES"
echo "market $MARKET (token $TOKEN, open_ts $OPEN_TS, k_bps $K_BPS, duration $DURATION)"
echo "vault  $(pda string:vault: pubkey:$MARKET)"
for i in 0 1 2; do
  echo "mint$i  $(pda string:mint: pubkey:$MARKET u8:$i)"
done
