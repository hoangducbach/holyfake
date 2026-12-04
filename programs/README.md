# Holyfake program

One Anchor program, specified in `docs/spec.md` section 6. Anchor 1.2.2 (`solana-v4` crate cohort), Solana CLI 4.1.2 (Agave, SBF platform tools from that release), host Rust 1.100.1 stable, LiteSVM 0.18.3. Built and tested in the Ubuntu WSL distro (not Docker: the 10 GB toolchain image filled drive C: twice).

## Layout

| Path | What |
|---|---|
| `programs/holyfake/src/` | the program. `lmsr.rs` is the pricing math, `solvency.rs` the vault check run at the end of every money-moving instruction |
| `programs/holyfake/tests/lmsr.rs` | LMSR fixed point against a 60-digit BigInt reference (host test, no SBF) |
| `tests/` | LiteSVM tests against the built `holyfake.so`. A separate cargo workspace, so `anchor build` never compiles LiteSVM |
| `scripts/` | the documented way to install, build and test |

## One-time setup

Needs the system packages `build-essential pkg-config libssl-dev libudev-dev curl`. Everything else installs under `$HOME`, without root:

```sh
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/setup-toolchain.sh
```

It installs rustup (`--profile minimal`, stable), Solana CLI 4.1.2 from `release.anza.xyz`, and the prebuilt `anchor` 1.2.2 binary from the Anchor GitHub release into `~/.local/bin` (it falls back to `cargo install` from the v1.2.2 tag if the binary is missing). Stages run separately with `setup-toolchain.sh rust|solana|anchor`. The scripts set `PATH` themselves through `scripts/env.sh`.

## Build and test

From Windows PowerShell:

```powershell
# Everything: math tests, anchor build (program + IDL), LiteSVM tests
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/test.sh

# One piece at a time
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/test-math.sh
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/build.sh
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/test-svm.sh
```

`test-svm.sh` passes its arguments to `cargo test`, for example `test-svm.sh --test compute_units`. The random test's size is set with `HOLYFAKE_RANDOM_MARKETS` and `HOLYFAKE_RANDOM_STEPS`.

Build output goes to `CARGO_TARGET_DIR=/home/bach/holyfake-target` on the Linux filesystem, never into the repo:

| File | What |
|---|---|
| `/home/bach/holyfake-target/deploy/holyfake.so` | the program |
| `/home/bach/holyfake-target/idl/holyfake.json` | the IDL, Anchor's new IDL format (spec 0.1.0) that Codama's `@codama/nodes-from-anchor` reads |
| `/home/bach/holyfake-target/types/holyfake.ts` | TypeScript types for the IDL |
| `/home/bach/holyfake-target/deploy/holyfake-keypair.json` | the program keypair. **Secret**: whoever holds it controls the first deploy to this address. Back it up outside the repo |

Program id: `2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW` (in `lib.rs` and `Anchor.toml`). After a fresh clone on another machine, put the keypair back at the path above before `anchor build`, or `anchor keys sync` will not match.

## Tests

| Spec test | Where |
|---|---|
| 1 random sequences, `vault ≥ max(supply)`, Σp = 1 ± 1e-6 | `tests/tests/random.rs`, and the pure model in `programs/holyfake/tests/lmsr.rs` |
| 2 MISS / HOLD / FAKE payouts | `tests/tests/lifecycle.rs` `settle_*`, and every finalized market in `random.rs` |
| 3 void pays `p_close` without overdrawing | `lifecycle.rs` `void_pays_closing_prices_without_overdrawing`, and every voided market in `random.rs` |
| 4 authorization and timing | `lifecycle.rs` (strangers, upgrade authority, close_ts, challenge period, substituted accounts) |
| 5 settle algorithm | not here: it lives in the TypeScript resolver |
| 6 compute units | `tests/tests/compute_units.rs`, results in `docs/measurements/` |

Time travel uses LiteSVM's `Clock` sysvar (`Env::warp`). The upgrade authority that `admin_init_config` checks is written into the ProgramData account by the harness, because LiteSVM deploys with none.
