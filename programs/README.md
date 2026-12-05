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
| security review fixes (SEC-2, 3, 5, 7, 8) | `tests/tests/security.rs`; the random test also covers all six end paths, the sweep and the fee withdrawal |

## Liveness and protocol funds

- Trading (buy, sell, mint set) runs from `open_ts` to `close_ts`. `open_ts` may be at most 15 minutes ahead at creation, and a market lasts at most 24 hours.
- A market nobody resolves can be voided by anyone at `close_ts + resolve_timeout_sec`. A market under review can be voided by anyone `review_timeout_sec` after it was flagged. Both timeouts are set in Config at init, each between 1 hour and 30 days.
- The admin may void a proposed market during its challenge period. An admin override restarts the challenge period. The resolver cannot flag a proposal once its challenge period is over.
- `admin_withdraw_fees` moves the fee vault to the treasury. `admin_sweep_market` moves `vault − liability` of a Finalized or Voided market to the treasury, so every holder who has not redeemed stays covered.

## Local network

`scripts/localnet.sh` runs `solana-test-validator` in WSL with the built program at its id, upgradeable, with a throwaway local admin key as upgrade authority (`--upgradeable-program <id> <so> <admin.json>`). Its keys live in `~/holyfake-localnet-keys` and never go to devnet.

```powershell
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/localnet.sh start   # fresh ledger, funds the 3 local keys
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/localnet.sh env     # writes .env.local (gitignored by .env.*)
# the local stack (api on port 4100), then setup with the local keys only (never the setup service, which reads .env):
docker compose -p holyfake-local --env-file .env --env-file .env.local -f compose.yaml -f compose.local.yaml up -d --build postgres api resolver
docker run --rm --env-file .env.local holyfake-local-resolver node --import tsx src/setup.ts
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/localnet.sh resume  # every ~20 min, see below
wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/localnet.sh stop    # or reset to delete the ledger
```

The validator refuses `--bind-address 0.0.0.0`, so it binds 127.0.0.1. Windows reaches it at `http://localhost:8899` through WSL's localhost forwarding, and Docker Desktop containers at `http://host.docker.internal:8899` (checked with a container; the WSL address `172.x` also answered). The ledger is in `~/holyfake-ledger`. RocksDB there keeps its write-ahead logs and grows by about 5 GB an hour; `resume` restarts the validator on the same ledger, which keeps every account and drops the logs (3.5 GB went to 0.56 GB).

## Going to devnet

1. Keys, in WSL (key files stay on your machine; nothing prints them):
   `solana-keygen new -o ~/holyfake-admin.json` and, if the resolver is a separate key, `solana-keygen new -o ~/holyfake-resolver.json`. One key may hold both roles.
2. Fund the admin with devnet SOL (`solana airdrop 2 ~/holyfake-admin.json -u devnet` or the web faucet). The resolver pays rent for every market, and the rent is not reclaimed: 0.003507 SOL each on devnet (3,502,000 lamports rent for the market, 3 mints and vault, plus a 5,000-lamport fee, from the creating transactions' balances; the local validator charges more rent, 0.009466 SOL).
3. Deploy, or upgrade later with the same command: `wsl -d Ubuntu -- bash -l /mnt/d/claude/holyfake/programs/scripts/deploy-devnet.sh ~/holyfake-admin.json`. It runs `solana program deploy <so> --program-id <program keypair> --keypair <admin> --upgrade-authority <admin> --url https://api.devnet.solana.com`.
4. In `.env`, by hand: `SOLANA_RPC_URL=https://api.devnet.solana.com`, `HOLYFAKE_PROGRAM_ID=2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW`, and `ADMIN_KEYPAIR` / `RESOLVER_KEYPAIR` set to the JSON arrays inside the key files (`[12,34,...]`, one line each).
5. Setup, once (idempotent; reruns change nothing and print the same addresses): `docker compose run --rm --build setup`. It reads `.env` through `env_file`, creates the test USDC mint (mint authority = resolver), the treasury (the resolver's USDC account, funded with 1,000,000 test USDC) and the program Config from `packages/config`, and prints only public addresses.
6. Paste the printed `USDC_MINT=` line into `.env`.
7. Restart the stack: `docker compose up -d --build`. The resolver logs `chain writes are on` and creates each new market on chain before storing it; the api serves on-chain prices and `POST /faucet`.

Optional, once: name the test USDC so explorers and wallets stop showing "Unknown Token": `docker compose run --rm --build token-metadata`. It creates a Metaplex Token Metadata account ("Holyfake Test USDC", `tUSDC`, icon and description from `docs/token/tusdc.json`, which wallets read from the raw GitHub URL once that file is pushed to `main`). The resolver key signs and pays; it must be the mint authority. The account costs its rent plus Metaplex's flat 0.01 SOL fee (about 0.0119 SOL on devnet). A rerun prints what the account holds and sends nothing; if the values in `apps/resolver/src/token-metadata.ts` have changed, add `--update` to overwrite them.

RPC limits (`config.chain.rpc`): every process sends at most 4 requests a second (2 in flight, 250 ms apart) and retries HTTP 429, 5xx and dropped connections up to 5 times with exponential backoff and jitter, honouring Retry-After. Public devnet allows about 100 requests per 10 s per IP and 40 per 10 s per method; with a private RPC URL the spacing can be lowered.

## Known limits (devnet build)

This build is for the devnet hackathon. Do not deploy it to mainnet as it is.

- **SEC-1: void refunds use the spot price at close.** The last trader before `close_ts` can move `p_close`, and with it every refund of a voided market. The fix is a time-weighted price.
- **SEC-4: Config cannot be changed.** There is no key rotation and no pause. One resolver key decides every outcome. The admin and the upgrade authority are single keys. The treasury is owned by the resolver key.
- **SEC-6: the per-trade limit only guards against typing mistakes.** Anyone can split a trade. Buying through complete sets (mint, then sell the unwanted outcomes) pays a lower fee than a direct buy.
- **SEC-9: no dependency or secret scanner has been run.** The upgrade-authority check in `admin_init_config` has only been tested against a ProgramData account that the test harness writes.
- **SEC-10: deploy with the upgradeable loader v3 only.** Use plain `solana program deploy` or `anchor deploy`. Do not use program-v4 and do not pass `--final`: `admin_init_config` reads the upgrade authority from the v3 ProgramData account.

Time travel uses LiteSVM's `Clock` sysvar (`Env::warp`). The upgrade authority that `admin_init_config` checks is written into the ProgramData account by the harness, because LiteSVM deploys with none.
