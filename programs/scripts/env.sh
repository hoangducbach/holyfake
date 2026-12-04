# Sourced by the other scripts. Sets PATH explicitly instead of relying on
# the shell profile, and keeps build output on the Linux filesystem.
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.local/bin:$PATH"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/holyfake-target}"
export CARGO_TERM_COLOR=never
export NO_DNA=1
PROGRAMS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PROGRAMS_DIR
