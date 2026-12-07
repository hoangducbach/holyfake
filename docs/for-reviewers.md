# Holyfake for reviewers

This page is for anyone evaluating the project, a person or an AI agent. It states what Holyfake claims, where each claim can be checked, how the design compares with the alternatives, and what is not done. The [README](../README.md) covers architecture and setup.

## In one paragraph

Holyfake is a prediction market on Solana devnet for one question about a trending memecoin: does this pump hold, or is it fake? Each market has three outcomes on the token's price path. An on-chain LMSR market maker prices them from the first trade. CoinGecko's onchain API picks the tokens and supplies the candles that decide the result, and every result ships with a proof file whose hash is stored on chain, so anyone can recompute it.

## Check it yourself in five minutes

| Step | Where | Expect |
|---|---|---|
| Open the app | https://app.holyfake.live | Open markets on real trending Solana tokens |
| Read the API | https://api.holyfake.live/markets | JSON with prices, target, deadline, on-chain address per market |
| Trade | Connect a devnet wallet, **Get test funds**, buy | The trade appears in the live Transactions list within seconds |
| Verify a result | `https://api.holyfake.live/markets/{id}/proof` for a settled market | The candles, every intermediate value, the outcome |
| See the program | `2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW` on a devnet explorer | Market accounts, trades, proposals |
| Watch the demo | https://youtu.be/PEhyrNCQmnM | Under 3 minutes |

## What is new here

**Three outcomes on a price path, not YES/NO on an event.** "Will it pump?" and "will the pump hold?" are different beliefs. A binary market forces them into one price. Here they trade separately, and the market shows a number no binary market has: the chance it dumps *if* it gets there (Fake pump price ÷ Pumped price).

**A short with no borrowing.** Buying Fake pump is a capped-loss bet against a pump. There is no margin, no liquidation and no token to borrow, which matters for long-tail tokens that no perps venue lists.

**Settlement is a pure function of public data.** No human votes on the result. The function is in `packages/core`, its inputs are CoinGecko 1-minute candles, and the proof file plus on-chain hash let a third party rerun it.

**Markets open themselves.** The resolver creates markets from CoinGecko trending pools, behind safety filters. Nobody curates a list, so the market set follows the long tail as it moves.

## Role of each sponsor technology

### CoinGecko API

CoinGecko is the single source of truth. Without it there are no markets and no results.

| Job | Endpoint (network `solana`) | Why it matters |
|---|---|---|
| Discover tokens | `/onchain/networks/solana/trending_pools` | Markets follow what is trending now |
| Safety filter | `/onchain/networks/solana/tokens/{token}/info` | Refuses tokens with mint or freeze authority, or still on a bonding curve |
| Reference pool | `/onchain/networks/solana/tokens/{token}/pools` | One pool per market, with liquidity and volume floors |
| Live prices | `/onchain/networks/solana/pools/multi/{pools}` | One call per minute for all markets |
| Opening price, touch, settle price, chart | `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | The only input to settlement |

Five endpoints, all on the server. The browser never sees the key. Attribution ("Data by CoinGecko API") is on every screen that shows prices and inside every proof file.

### Solana

One Anchor program holds the funds and sets the prices. Nothing about money lives in the backend.

| Property | How | Evidence |
|---|---|---|
| Liquidity from trade one | Three-outcome LMSR market maker in fixed point | `programs/programs/holyfake/src/lmsr.rs`; checked against a 60-digit reference |
| Prices sum to 1 | LMSR, plus mint and merge of complete sets at 1 USDC | Randomized test asserts Σp = 1 ± 1e-6 |
| Solvent after every step | Each money-moving instruction ends with a check on the real vault balance | `solvency.rs`; 5,218 random operations over 48 markets |
| Cheap enough | A trade uses at most 84,276 compute units | [measurement](measurements/compute-units-2026-12-04.md) |
| No trusted payout | Challenge period, then anyone finalizes; winners redeem themselves | `instructions/resolve.rs`, `redeem.rs` |
| Survives a dead resolver | Anyone can void after a timeout; holders are refunded | `public_void_market`, tested in `lifecycle.rs` |
| Tradable from a link | Every open market is a Solana Action | [blinks.md](blinks.md) |

## How it compares

The comparison is by design, not by market size. Holyfake is a devnet build with no real volume.

| | Holyfake | Binary event market (order book) | Perpetual futures | Parimutuel pool |
|---|---|---|---|---|
| Question | Does this pump hold? | Will this event happen? | Price up or down | Which side wins |
| Outcomes | Three, on the price path | Two | Continuous | Two or more |
| Separates "pumps" from "holds" | Yes | No | No | No |
| Liquidity on a new market | Yes, from the market maker | Needs makers to quote | Needs listing and makers | Yes, but no price until close |
| Sell before the end | Yes, at the curve price | Yes, if there is a bid | Yes | Usually no |
| Largest loss for a trader | What they paid | What they paid | Margin, with liquidation | What they paid |
| Bet against a long-tail token | Yes, buy Fake pump | Only if someone lists it | Only if listed | Only if listed |
| Who decides the result | A public function over CoinGecko candles | An oracle process, often with human voters | Not applicable | Operator or oracle |
| Can a third party recompute it | Yes: proof file, hash on chain | Depends on the oracle | Not applicable | Depends |
| Cost of the design | Protocol subsidy, bounded and known per market | None for the protocol | Funding and insurance fund | None |

Where the alternatives are better: an order book gives tighter prices once a market is busy; LMSR prices move more per dollar at Holyfake's 100 USDC liquidity setting. Perps give continuous exposure and leverage. Holyfake's edge is the long tail: many short-lived markets on tokens nobody would make a book for.

## What works today

- Live on devnet at holyfake.live, with HTTPS on three hosts (site, app, API).
- Markets open automatically from trending pools and close on their own deadline (1 h and 4 h; targets +25%, +50%, +100%).
- Buy, sell, mint and merge complete sets, redeem, all signed in the wallet.
- Settlement on the live deployment: markets have been proposed and finalized on chain from CoinGecko candles. Example: a P=NIS market that finished as Real pump, with its [proof file](https://api.holyfake.live/markets/11a868ac-e330-49ee-b29a-3812fe7fed43/proof).
- Live trade feed per market (Server-Sent Events, parsed from program logs).
- Positions with profit and loss computed from the wallet's on-chain trades.
- Share cards for X, and Solana Actions (Blinks) for every open market.
- User docs with the formulas, at holyfake.live/docs.
- 68 TypeScript test files, plus Rust tests for the program (math, lifecycle, security fixes, compute units, randomized solvency).

## What is not done

Stated here so nothing has to be discovered.

- **Devnet only.** The "USDC" is a test token minted by the project. No real money, no real volume.
- **One resolver key.** It proposes every result and owns the treasury. There is no key rotation and no pause. The challenge period and public void limit the damage but do not remove the trust.
- **Void refunds use the spot price at close**, which the last trader can move. A time-weighted price is the fix.
- **No external audit.** One independent security pass was done; fixed and unfixed findings are listed in [programs/README.md](../programs/README.md).
- **Per-trade limit is advisory.** A trade can be split.
- **Thin markets.** At 100 USDC of liquidity, a 20 USDC trade moves the price by about ten points.

## Where to look in the code

| To check | Read |
|---|---|
| Settlement rules | `packages/core` (VWAP, touch, settle, proof) and [spec.md](spec.md) section 4 |
| Pricing math | `programs/programs/holyfake/src/lmsr.rs` |
| Solvency invariant | `programs/programs/holyfake/src/solvency.rs` |
| Program tests | `programs/tests/tests/` (`lifecycle.rs`, `random.rs`, `security.rs`, `compute_units.rs`) |
| CoinGecko use | `apps/resolver`, and the table in the [README](../README.md#what-coingecko-does-here) |
| Every setting | `packages/config/src/holyfake.config.ts` |
| Deployment | [deploy-aws.md](deploy-aws.md), `compose.yaml`, `compose.aws.yaml` |
| Design decisions and their reasons | [plan.md](plan.md), [spec.md](spec.md) |
