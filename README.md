# Holyfake

**Does this pump hold, or is it fake?** Holyfake is a prediction market on Solana for the question memecoin traders ask every day. Each market follows one trending token, one price level and one deadline. CoinGecko data decides the result, and anyone can recompute it.

Built for the Long Tail hackathon (CoinGecko API × Solana), December 2026. It runs on Solana devnet with a test token; no real money is used.

## How a market works

A market asks: does the token reach a level K above its opening price before the deadline, and is it still there at the end? Every price path lands in exactly one of three results, so 1 USDC always splits into three tokens.

| Result | Pays 1 USDC when |
|---|---|
| Never got there | the price never touched K |
| Real pump | the price touched K and settled at or above K |
| Fake pump | the price touched K and settled below K |

"Pumped" is Real pump plus Fake pump. Each market shows one number: **the chance it dumps if it gets there**, which is the Fake pump price divided by the Pumped price.

- Think a pump is fake? Buy Fake pump. It is insurance if you hold the token, and a short if you do not, with no borrowing.
- Think it is real? Buy Real pump for a few cents. The most you can lose is what you paid.

## What CoinGecko does here

All market data comes from the CoinGecko API (onchain endpoints, network `solana`), through the backend only.

| Job | Endpoint | When |
|---|---|---|
| Find tokens worth a market | `/onchain/networks/solana/trending_pools` | every 15 minutes |
| Refuse unsafe tokens | `/onchain/networks/solana/tokens/{token}/info` | once per token, cached 24 h |
| Pick the reference pool | `/onchain/networks/solana/tokens/{token}/pools` | when opening |
| List prices | `/onchain/networks/solana/pools/multi/{pools}` | every 60 s, one call for all markets |
| Opening price, touch, settle price, chart | `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | every 60 s per pool |

A token gets a market only if its pool has at least $50,000 of liquidity and $10,000 of hourly volume, is at least two hours old, has left its bonding curve, and the token has no mint or freeze authority.

**Settlement is a pure function of the 1-minute candles.** "Touched" means a candle *closed* at or above K, never a wick. The settle price is the volume-weighted average of the last five minutes. If ten or more minutes of candles are missing, the market goes under review instead of paying out. Each settled market publishes a proof file (the candles and every intermediate value) at `/markets/{id}/proof`; its sha256 is stored on chain.

## What Solana does here

One Anchor program holds the money and sets the prices.

- One vault per market, three outcome mints, and a three-outcome LMSR market maker in fixed point. The three prices always sum to 1, and the protocol's worst-case loss per market is known in advance.
- Buy, sell, mint a complete set, merge a set, redeem. Every instruction that moves tokens ends with a solvency check on the real vault balance and mint supplies.
- The resolver proposes a result with the proof hash. After a challenge period anyone can finalize, and winners redeem 1 USDC per token. If the resolver disappears, anyone can void the market after a timeout and holders are refunded.
- A buy or sell uses at most 84,276 compute units ([measurement](docs/measurements/compute-units-2026-12-04.md)).

| On devnet | Address |
|---|---|
| Program | `2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW` |
| Test USDC mint | `8FEpqJo6sBLrdkW8JGd7N4KzMARLjMBYeeuRYTDvqPa8` |

The "USDC" in the app is a test token this project mints on devnet. It is not Circle's USDC and has no value.

## Run it

You need Docker only.

```sh
cp .env.example .env    # then set COINGECKO_API_KEY
docker compose up --build
```

Open http://localhost:3000. The API answers at http://localhost:4000/markets.

With only the CoinGecko key set, markets open and settle in Postgres and the app is read-only. To trade, the resolver needs a Solana key and the program address:

```sh
powershell -ExecutionPolicy Bypass -File scripts\set-key.ps1   # stores the key without showing it
docker compose run --rm --build setup                          # creates the test USDC and the config, prints public addresses
docker compose up -d --build
```

In the app: connect a wallet set to devnet, click **Get test funds**, then buy.

## Layout

| Path | What it is |
|---|---|
| `apps/web` | Next.js 16 app (HeroUI v3, Tailwind 4, TanStack Query) |
| `apps/api` | Hono API: markets, candles, proofs, faucet |
| `apps/resolver` | Opens markets from CoinGecko, stores candles, settles, syncs to the chain |
| `packages/core` | Pure functions: VWAP, touch, settle, proof, API schemas |
| `packages/client` | Generated program client, LMSR quotes, transaction builders |
| `packages/config` | Every non-secret setting, in one file |
| `packages/db` | Postgres schema and migrations (Drizzle) |
| `programs/` | The Anchor program, its tests and build scripts |
| `docs/` | [Plan](docs/plan.md), [build spec](docs/spec.md), measurements |

## Checks

Node and pnpm run inside Docker.

```sh
docker build -f docker/Dockerfile --target deps -t holyfake-dev .
docker run --rm holyfake-dev pnpm test
docker run --rm holyfake-dev pnpm typecheck
docker run --rm holyfake-dev pnpm lint
```

The program's tests run with the Rust toolchain; see [programs/README.md](programs/README.md). They include a randomized run of 5,218 buys, sells, mints and merges over 48 markets that checks solvency after every step.

## Known limits

This is a devnet build. The program was reviewed by an independent security pass; what was not fixed is listed in [programs/README.md](programs/README.md). The largest: a voided market refunds at the spot price at close, which the last trader can move. Do not use it with real funds.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
