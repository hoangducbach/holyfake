# Holyfake: build spec

The working contract for code. It condenses the PRD and the technical document and records how their conflicts were settled. Where this file and `plan.md` disagree, this file wins.

## 1. Product in one paragraph

Each market follows one Solana token, one price level K above the opening price P0, and one deadline. Every price path lands in exactly one of three outcomes, so 1 USDC always splits into three outcome tokens.

| Outcome | Index | Label shown to people | Pays 1 USDC when |
|---|---|---|---|
| MISS | 0 | Never got there | price never touched K before the deadline |
| HOLD | 1 | Real pump | price touched K and settled at or above K |
| FAKE | 2 | Fake pump | price touched K and settled below K |
| TOUCH | – | Pumped | HOLD + FAKE. Not a mint: buying it buys equal HOLD and FAKE in one transaction |

Shown on every market: "x% chance it dumps if it gets there" = price(FAKE) / (price(HOLD) + price(FAKE)).

## 2. Market rules

| Parameter | Value | Config key |
|---|---|---|
| K levels | +25%, +50%, +100% over P0 | `market.kLevelsBps` |
| Durations | 1 h, 4 h | `market.durationsSec` |
| P0 | VWAP of the 5 one-minute candles before `open_ts`; fewer than 3 candles: do not open | `market.openPrice*` |
| Touch | a 1-minute candle **closes** at or above K, or the settle price is at or above K. Never the candle high | – |
| Settle price S | VWAP of candles in the last 5 minutes before `close_ts` | `settle.settlePrice*` |
| Challenge period | 5 minutes on devnet | `settle.challengePeriodSec` |
| Open markets at once | 60 (10 tokens × 3 levels × 2 durations) | `market.maxOpenMarkets` |

`open_ts` is the next whole minute after the decision to open. `close_ts = open_ts + duration`. All timestamps are unix seconds.

### Token filters (all must pass)

1. Quote token is SOL or USDC.
2. `reserve_in_usd` ≥ 50,000.
3. `volume_usd.h1` ≥ 10,000.
4. Pool is at least 2 hours old (`pool_created_at`).
5. Pool has left its bonding curve (`launchpad_details` graduation).
6. Token has no mint authority and no freeze authority.
7. Token is not flagged as honeypot.

Reference pool: the pool of that token with the largest `reserve_in_usd`, fixed for the life of the market. A token gets at most one open market per (K, duration). Two trending pools of the same token count as one token.

## 3. Candles and exact arithmetic

A candle is `{ t, o, h, l, c, v }`: `t` is the open time in unix seconds, the rest are decimal strings. The CoinGecko SDK returns JSON numbers; convert each with `String(n)` once at the boundary and never use floating point after that. All comparisons and sums use `decimal.js`.

```
VWAP = Σ vᵢ · (hᵢ + lᵢ + cᵢ) / 3  ÷  Σ vᵢ
```

## 4. Settle algorithm (pure function of the candle list)

1. Wait until `close_ts + 120 s`.
2. Fetch 1-minute OHLCV with `before_timestamp = close_ts − 1`, `limit = duration/60 + 10`.
3. Keep candles with `open_ts ≤ t < close_ts`, sorted ascending.
4. If there are 10 or more consecutive minutes with no candle, including the start and the end of the period: result is **under review**.
5. S = VWAP of the candles in the last 5 minutes. Fewer than 3 candles there, or zero total volume: **under review**.
6. `touched` = some candle close ≥ K, or S ≥ K.
7. `held` = S ≥ K. Outcome: MISS if not touched; HOLD if touched and held; FAKE if touched and not held.

### Proof file

Canonical JSON (sorted keys, numbers as strings): `market`, `source` (endpoint, parameters, fetch time, "Data by CoinGecko API"), `pool`, `open_ts`, `close_ts`, `p0`, `k`, `candles`, `s`, `touched`, `held`, `outcome`. Its sha256 goes on chain; the file is served at a fixed public URL.

## 5. CoinGecko use

Base `https://pro-api.coingecko.com/api/v3`, key in header `x-cg-pro-api-key`, network id `solana`. Calls go through the backend only, with the official SDK.

| Job | Endpoint | When |
|---|---|---|
| Candidate tokens | `/onchain/networks/solana/trending_pools?include=base_token,quote_token&duration=1h` | every 15 min |
| Token safety | `/onchain/networks/solana/tokens/{token}/info` | once per candidate, cached 24 h |
| Reference pool | `/onchain/networks/solana/tokens/{token}/pools` | when opening |
| Pool state | `/onchain/networks/solana/pools/{pool}` | when opening |
| List prices | `/onchain/networks/solana/pools/multi/{pools}` | every 60 s, one call for all open markets |
| P0, S, touch, chart | `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=1&currency=usd&token=base` | every 60 s for each pool with an open or unsettled market; stored in Postgres |

"Touched" label before settlement: after each candle fetch, the label is set from the first stored candle **close** at or above K. The multi-pool price is for display only. The official result is always recomputed at settlement.

Errors: 429 → retry with exponential backoff and jitter. 401 → stop and alert. 500/503/timeout → retry; a settlement failing for over 30 minutes puts the market under review.

"Data by CoinGecko API" with a link appears wherever prices or candles are shown, and in the proof file.

## 6. Solana program

One Anchor program on devnet. USDC is a test mint the team creates (6 decimals). One vault per market.

### Accounts

| Account | Seeds | Holds |
|---|---|---|
| Config | `["config:"]` | admin, resolver, USDC mint, fee bps, challenge period, per-trade limit, treasury |
| Market | `["market:", token_mint, open_ts, k_bps, duration]` | reference pool, P0 and K (u128 × 10¹⁸, stored only), open_ts, close_ts, state, outcome, proof hashes (open and settle), proposal time, LMSR `b` and `q[3]`, closing prices `p_close[3]`, bumps |
| Outcome mints | `["mint:", market, idx]` | SPL Token, 6 decimals, mint authority = Market PDA |
| Vault | `["vault:", market]` | USDC token account owned by the Market PDA |
| Fee vault | `["fees:"]` | trading fees, separate from market vaults |

### Instructions

| Instruction | Caller | Does | Checks |
|---|---|---|---|
| `admin_init_config` | admin | creates Config | once |
| `resolver_create_market` | resolver | creates Market, 3 mints, vault; moves subsidy `b·ln 3` USDC from treasury to vault | resolver signature, `open_ts` ≥ now, K > P0 |
| `user_buy` | user | pays LMSR cost + fee, receives outcome tokens | open, before `close_ts`, cost ≤ `max_cost`, amount ≤ limit |
| `user_sell` | user | returns outcome tokens, receives LMSR value − fee | same, return ≥ `min_return` |
| `user_mint_set` | user | pays n USDC, receives n of each outcome token. No fee | before `close_ts` |
| `user_merge_set` | user | burns n of each, receives n USDC. No fee | before an outcome is proposed |
| `resolver_propose_outcome` | resolver | records outcome, settle price, proof hash; freezes `p_close`; starts the challenge period | after `close_ts` |
| `resolver_flag_review` | resolver | moves to under review, locks payouts | after `close_ts` |
| `admin_override_outcome` | admin | corrects the outcome | during the challenge period |
| `admin_void_market` | admin | voids a market under review | state is under review |
| `public_finalize_market` | anyone | finalizes | challenge period over |
| `user_redeem` | holder | burns tokens; pays 1 USDC per winning token, or `p_close[i]` per token if voided | finalized or voided |

Lifecycle: Open → (after `close_ts`) Proposed → Finalized, or → Under review → Voided or back to Proposed. No path moves money out of a vault before Finalized or Voided, except `user_merge_set` while open. Trading stops at `close_ts` by a time check in each instruction; there is no crank.

Events on every money movement: `MarketCreated`, `Traded`, `OutcomeProposed`, `MarketFinalized`, `Redeemed`.

### Pricing: three-outcome LMSR

```
C(q) = b · ln Σ exp(qᵢ / b)        pᵢ = exp(qᵢ / b) / Σ exp(qⱼ / b)        Σ pᵢ = 1
```

Buying Δ of outcome i costs `C(q + Δ·eᵢ) − C(q)`; selling returns `C(q) − C(q − Δ·eᵢ)`. At creation `q = 0`, each price is 1/3, subsidy is `b·ln 3`. Worst-case loss for the protocol is `b·ln 3` per market.

- Compute in the stable form `C = m + b·ln Σ exp((qᵢ − m)/b)` with `m = max qᵢ`.
- Fixed-point math. What users pay rounds up, what they receive rounds down, to 1 micro-USDC, so rounding only ever leaves the vault with extra.
- **Solvency check at the end of every instruction**: read the real vault balance and the real supply of the 3 mints; fail if `vault < max(supply)`. This check uses no LMSR math, so it also catches bugs in the pricing code.
- Voided markets pay `p_close[i]` per token. This always fits in the vault because `C(q) = Σ pᵢqᵢ + b·H(p)` with `H ≥ 0`. (The PRD said "opening price"; that has no such guarantee, so closing price is the rule.)

### Required tests

1. Randomized: thousands of random buy/sell/mint/merge sequences; after each step `vault ≥ max(supply)` and prices sum to 1 ± 10⁻⁶.
2. The three settle scenarios MISS, HOLD, FAKE: correct payout, losing tokens get 0.
3. Void: paying `p_close` never overdraws the vault.
4. Authorization: a stranger cannot call resolver or admin instructions; no buy after `close_ts`; no redeem before finalization.
5. Settle algorithm on stored real candles, including a wick through K (candle high ≥ K, close < K → not touched) and a 15-minute gap (→ under review).
6. Compute units of `user_buy` and `user_sell` at large `q`.

## 7. Conflicts settled

| Topic | Rule |
|---|---|
| Refund for a voided market | closing prices `p_close`, not opening prices |
| Fee on mint set and merge set | none |
| How a buy works | direct LMSR buy, not mint-then-sell |
| TOUCH | not a mint; equal HOLD + FAKE in one transaction |
| "Touched" label | from candle closes only; multi-pool price is a filter |
| Number of open markets | capped by `market.maxOpenMarkets` |

## 8. Program changes after the security review (4 Dec 2026)

These override section 6 where they differ.

| Area | Rule now |
|---|---|
| Trading window | `user_buy`, `user_sell` and `user_mint_set` need `open_ts ≤ now < close_ts`. `user_merge_set` is unchanged |
| Market creation | `open_ts` at most 15 minutes ahead; `duration_sec` at most 24 hours; `k_bps` and `duration_sec` above zero |
| Zero-value burns | A sell whose net return is 0 fails. A redeem in a voided market that would pay 0 fails. Losing tokens in a finalized market still burn for 0 |
| Flag for review | On a proposed market, only inside the challenge period |
| Admin override | Restarts the challenge period |
| Admin void | Also allowed on a proposed market inside the challenge period |
| `public_void_market` (new, anyone) | Voids a market still open at `close_ts + resolve_timeout_sec`, or under review for `review_timeout_sec`. Both timeouts are in Config, each between 1 hour and 30 days |
| `admin_withdraw_fees` (new) | Moves the fee vault balance to the treasury |
| `admin_sweep_market` (new) | For a finalized or voided market, moves `vault − liability` to the treasury and ends with the solvency check |
| Solvency check | Before resolution `vault ≥ max(supply)`; finalized `vault ≥ winning supply`; voided `vault ≥ floor(Σ supplyᵢ · p_closeᵢ)` |
| Accounts | Config adds `resolve_timeout_sec`, `review_timeout_sec`. Market adds `review_started_at` |
| Events | Adds `MarketFlagged`, `MarketVoided`, `FeesWithdrawn`, `MarketSwept` |

Lifecycle edges added: Open → Voided (timeout), Proposed → Voided (admin), Under review → Voided (timeout). Money leaves a vault through sell, merge, redeem and sweep only.

Known limits of this devnet build are listed in `programs/README.md`. The largest: a voided market refunds at the spot price at close, which the last trader can move.
