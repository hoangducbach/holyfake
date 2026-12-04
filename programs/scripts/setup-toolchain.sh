#!/usr/bin/env bash
# Installs the pinned toolchain under $HOME, no root needed.
# Usage: setup-toolchain.sh [rust|solana|anchor|all]   (default: all)
# System packages it expects: build-essential pkg-config libssl-dev libudev-dev curl.
set -euo pipefail
source "$(dirname "$0")/env.sh"

SOLANA_VERSION=4.1.2
ANCHOR_VERSION=1.2.2
stage="${1:-all}"

install_rust() {
  if ! command -v rustup >/dev/null; then
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
      | sh -s -- -y --profile minimal --default-toolchain stable --no-modify-path
  fi
  rustc --version
  cargo --version
}

install_solana() {
  if ! solana --version 2>/dev/null | grep -q "$SOLANA_VERSION"; then
    sh -c "$(curl -sSfL https://release.anza.xyz/v$SOLANA_VERSION/install)"
  fi
  solana --version
}

install_anchor() {
  if anchor --version 2>/dev/null | grep -q "$ANCHOR_VERSION"; then
    anchor --version
    return
  fi
  # Prebuilt release binary from the Anchor repository, if one exists.
  mkdir -p "$HOME/.local/bin"
  url="https://github.com/solana-foundation/anchor/releases/download/v$ANCHOR_VERSION/anchor-$ANCHOR_VERSION-x86_64-unknown-linux-gnu"
  if curl -sSfL -o "$HOME/.local/bin/anchor" "$url"; then
    chmod +x "$HOME/.local/bin/anchor"
    echo "anchor: prebuilt binary from $url"
  else
    echo "anchor: no prebuilt binary at $url, building from source"
    cargo install --git https://github.com/solana-foundation/anchor --tag "v$ANCHOR_VERSION" anchor-cli --locked \
      --root "$HOME/.local"
  fi
  "$HOME/.local/bin/anchor" --version
}

case "$stage" in
  rust) install_rust ;;
  solana) install_solana ;;
  anchor) install_anchor ;;
  all) install_rust; install_solana; install_anchor ;;
  *) echo "unknown stage $stage" >&2; exit 2 ;;
esac
