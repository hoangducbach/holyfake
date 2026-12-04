# Compute units of user_buy and user_sell (2026-12-04)

**Verdict.** A buy or sell fits in the default 200,000 CU with room to spare. The worst case measured is 84,202 CU (a sell, with classic SPL Token 3.5.0), 42% of the limit. No compute budget instruction or lookup-table `exp` is needed.

## Setup

- Program: `holyfake.so` from `anchor build` (Anchor 1.2.2, release profile, `lto = "fat"`, `overflow-checks = true`), program id `2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW`.
- VM: LiteSVM 0.18.3 (Agave 4.3.2 runtime), mainnet feature set.
- Token program: measured twice. Once with p-token, which LiteSVM's mainnet feature set loads in place of SPL Token (`replace_spl_token_with_p_token` is active there), and once with that feature off, so the classic SPL Token 3.5.0 program runs. Whichever one devnet runs, the numbers fall between the two.
- Each transaction holds the single program instruction with no compute budget instruction, so it runs under the default limit.
- Fee 100 bps, so both token transfers of a trade (cost to the vault, fee to the fee vault) really happen.
- Harness: `programs/tests/tests/compute_units.rs`. Rerun with `programs/scripts/test-svm.sh --test compute_units`.

CU counts are deterministic. Two separate runs gave identical counts for identical states. Every measured transaction is asserted to succeed, and the other test files check that the same instructions move the right amounts.

## Results

`b` and `q` are in micro-units (1 USDC = 1,000,000). Each row is one buy of `amount`, then a sell of the same amount from the resulting state.

| State | b | Trade | p-token buy | p-token sell | SPL Token buy | SPL Token sell |
|---|---|---|---|---|---|---|
| fresh, q = 0 | 1,000 USDC | 1 MISS | 49,760 | 49,814 | 63,290 | 63,555 |
| fresh, q = 0 | 1,000 USDC | 5b HOLD | 52,697 | 52,750 | 66,187 | 66,451 |
| large q = (30b, 28b, 25b) | 1,000 USDC | 1 FAKE | 64,711 | 64,762 | 78,243 | 78,505 |
| large q = (30b, 28b, 25b) | 1,000 USDC | b MISS | 64,351 | 64,402 | 77,881 | 78,143 |
| q_MISS ≈ 2^50 | 1,000 USDC | 1 HOLD | 39,681 | 36,194 | 53,171 | 40,757 |
| q_MISS ≈ 2^50 | 1,000 USDC | 1 MISS | 39,657 | 39,709 | 53,187 | 53,450 |
| fresh, q = 0 | 1,000,000 USDC (B_MAX) | 1 MISS | 48,981 | 49,035 | 62,471 | 62,736 |
| fresh, q = 0 | B_MAX | 5b HOLD | 53,556 | 53,609 | 67,046 | 67,310 |
| large q = (30b, 28b, 25b) | B_MAX | 1 FAKE | 66,477 | 66,527 | 79,946 | 80,207 |
| large q = (30b, 28b, 25b) | B_MAX | b MISS | 66,093 | 66,144 | 79,583 | 79,845 |
| q_MISS ≈ 2^50 | B_MAX | 1 HOLD | 39,681 | 36,194 | 53,171 | 40,757 |
| q_MISS ≈ 2^50 | B_MAX | 1 MISS | 39,678 | 39,730 | 53,168 | 53,431 |
| random sweep, 60 buys + 60 sells, all gaps < 45b | 10,000 USDC | 1 to 8b | max 69,476 | max 70,501 | max 82,987 | max 84,202 |

No-math baseline, same accounts and solvency check, no LMSR:

| Instruction | p-token | SPL Token |
|---|---|---|
| user_mint_set (1 transfer + 3 mint_to) | 39,664 | 57,352 |
| user_merge_set (3 burns + 1 transfer) | 39,441 | 57,762 |

## What limits it

These figures are inferred from the differences between rows, not from a profiler.

- **Fixed cost, about 36 to 40k CU.** This is Anchor loading and checking 11 accounts and re-deriving 7 PDAs from stored bumps (config, market, 3 mints, vault, fee vault). It also covers 3 token CPIs, 4 account reloads for the solvency check, and the `Traded` event. `user_mint_set`, which does no math, costs 39.7k with p-token. A trade whose exponentials all underflow costs about the same (36 to 40k, the q ≈ 2^50 rows).
- **LMSR math, up to about 30k CU on top.** A trade evaluates `C(q)` twice. Each evaluation is up to two `exp` Taylor series and one `ln` series in Q64.64 with u128 multiplies. The math is heaviest when every gap `max q − qᵢ` is below 45b, so no `exp` underflows: 64 to 70k with p-token. Trade size and `b` barely matter, because `exp` reduces its argument modulo ln 2 first.
- **Token program, plus 13 to 18k CU** for classic SPL Token over p-token. A buy makes 3 token CPIs and a set makes 4.

## Headroom

The worst case is 84,202 CU against 200,000, which leaves 115k.

A TOUCH buy (equal HOLD and FAKE in one transaction) is two `user_buy` instructions, so it needs about 2 × 84k = 168k with classic SPL Token. Without a compute budget instruction, the runtime grants 200k per instruction up to 1.4M per transaction, so the pair fits. That rule is from the runtime's defaults: a two-instruction transaction was not measured here. A client that sets an explicit limit should ask for at least 90k per buy.
