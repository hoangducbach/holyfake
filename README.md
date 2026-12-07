# Holyfake

**Does this pump hold, or is it fake?** Holyfake is a prediction market on Solana for the question memecoin traders ask every day. Each market follows one trending token, one price level and one deadline. CoinGecko data decides the result, and anyone can recompute it.

Built for the Long Tail hackathon (CoinGecko API × Solana), December 2026. It runs on Solana devnet with a test token; no real money is used.

| | |
|---|---|
| Live site | https://holyfake.live |
| App | https://app.holyfake.live |
| API | https://api.holyfake.live/health |
| Demo video | https://youtu.be/PEhyrNCQmnM |
| For reviewers and AI agents | [docs/for-reviewers.md](docs/for-reviewers.md) (short index: [llms.txt](llms.txt)) |

This README covers the architecture and how to run it. The product case, the comparison with other market designs and the evidence for each claim are in [docs/for-reviewers.md](docs/for-reviewers.md).

## How a market works

A market asks: does the token reach a level K above its opening price before the deadline, and is it still there at the end? Every price path lands in exactly one of three results, so 1 USDC always splits into three tokens.

```mermaid
flowchart TD
  A["Market opens at price P0<br/>target K = P0 x (1 + k)"] --> B{"Did a 1-minute candle<br/>close at or above K?"}
  B -->|No| M["Never got there"]
  B -->|Yes| C{"Settle price<br/>at or above K?"}
  C -->|Yes| H["Real pump"]
  C -->|No| F["Fake pump"]
```

| Result | Pays 1 USDC when |
|---|---|
| Never got there | the price never touched K |
| Real pump | the price touched K and settled at or above K |
| Fake pump | the price touched K and settled below K |

"Pumped" is Real pump plus Fake pump. Each market shows one number: **the chance it dumps if it gets there**, which is the Fake pump price divided by the Pumped price.

- Think a pump is fake? Buy Fake pump. It is insurance if you hold the token, and a short if you do not, with no borrowing.
- Think it is real? Buy Real pump for a few cents. The most you can lose is what you paid.

## Architecture

Three services and one on-chain program. The resolver is the only part that talks to CoinGecko, and it never holds user funds.

```mermaid
flowchart LR
  CG["CoinGecko API<br/>onchain endpoints"]
  subgraph Server["One host, Docker Compose"]
    R["Resolver<br/>open, store candles, settle"]
    DB[("Postgres<br/>markets, candles, trades")]
    API["API (Hono)<br/>markets, proofs, trade stream, Blinks"]
    WEB["Web (Next.js 16)"]
  end
  subgraph Solana["Solana devnet"]
    P["Anchor program"]
    V[("Per market: vault<br/>+ 3 outcome mints")]
  end
  U["Trader's wallet"]

  CG -->|"trending pools, token info, candles"| R
  R --> DB
  API --> DB
  WEB -->|"REST + SSE"| API
  R -->|"create market, propose result + proof hash"| P
  API -->|"read accounts, parse trade events"| P
  P --- V
  U -->|"signs buy, sell, mint set, merge, redeem"| P
  U --> WEB
```

| Part | Path | Job |
|---|---|---|
| Web | `apps/web` | Next.js 16, HeroUI v3, Tailwind 4, TanStack Query. Landing page, app, docs. Builds transactions in the browser; the wallet signs them. |
| API | `apps/api` | Hono. Markets, candles, proof files, a live trade stream (SSE), the test-funds faucet, Solana Actions (Blinks). |
| Resolver | `apps/resolver` | Scheduled jobs: find tokens, open markets, store candles, settle, sync to the chain. |
| Program | `programs/` | Anchor. Holds the money, prices trades, pays out. |
| Core | `packages/core` | Pure functions shared by API and resolver: VWAP, touch, settle, proof, API schemas. |
| Client | `packages/client` | Generated program client, LMSR quotes, transaction builders. |
| Config | `packages/config` | Every non-secret setting, in one file. |
| DB | `packages/db` | Postgres schema and migrations (Drizzle). |

### Market lifecycle

```mermaid
stateDiagram-v2
  [*] --> Open: resolver creates the market on chain
  Open --> Closed: deadline reached, trading stops
  Closed --> Proposed: resolver proposes result + proof hash
  Closed --> UnderReview: 10+ minutes of candles missing
  Proposed --> Finalized: challenge period over, anyone can finalize
  Finalized --> [*]: winners redeem 1 USDC per token
  Closed --> Voided: resolver gone past the timeout, anyone can void
  Proposed --> UnderReview: flagged inside the challenge period
  UnderReview --> Proposed: resolver proposes again
  UnderReview --> Voided: admin, or anyone after the review timeout
  Voided --> [*]: holders refunded at closing prices
```

### A trade, end to end

```mermaid
sequenceDiagram
  participant W as Wallet
  participant Web as Web app
  participant P as Anchor program
  participant API as API
  Web->>P: read market account (quantities, fee, limits)
  Web->>Web: quote with the same LMSR math as the program
  Web->>W: unsigned buy transaction with max cost
  W->>P: signed transaction
  P->>P: price, move USDC to vault, mint outcome tokens, solvency check
  P-->>API: Traded event in the transaction logs
  API-->>Web: new row on the live trade stream (SSE)
```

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

```mermaid
flowchart LR
  C["1-minute candles<br/>from CoinGecko"] --> S["settle()<br/>pure function in packages/core"]
  S --> O["touched, held,<br/>settle price, outcome"]
  S --> PF["proof file<br/>candles + every intermediate value"]
  PF --> H["sha256"]
  H --> CH["stored on chain<br/>with the proposed result"]
  PF --> PUB["served at /markets/{id}/proof"]
  PUB -. "anyone reruns settle() and compares" .-> O
```

## What Solana does here

One Anchor program holds the money and sets the prices.

- One vault per market, three outcome mints, and a three-outcome LMSR market maker in fixed point. The three prices always sum to 1, and the protocol's worst-case loss per market is known in advance.
- Buy, sell, mint a complete set, merge a set, redeem. Every instruction that moves tokens ends with a solvency check on the real vault balance and mint supplies.
- The resolver proposes a result with the proof hash. After a challenge period anyone can finalize, and winners redeem 1 USDC per token. If the resolver disappears, anyone can void the market after a timeout and holders are refunded.
- A buy or sell uses at most 84,276 compute units ([measurement](docs/measurements/compute-units-2026-12-04.md)).
- Every open market is also a Solana Action, so it can be traded from a link ([docs/blinks.md](docs/blinks.md)).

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

### Routes and hosts

Locally everything is on one host: `/` is the landing page, `/app` the markets, `/docs` the user docs. In production the app has its own host: set `NEXT_PUBLIC_APP_URL` and the app is served from that host's root. [docs/deploy-aws.md](docs/deploy-aws.md) describes the live setup: one EC2 instance, Docker Compose, and Caddy for HTTPS on three host names.

## Layout

| Path | What it is |
|---|---|
| `apps/web` | Next.js 16 app (HeroUI v3, Tailwind 4, TanStack Query) |
| `apps/api` | Hono API: markets, candles, proofs, trades, faucet, Blinks |
| `apps/resolver` | Opens markets from CoinGecko, stores candles, settles, syncs to the chain |
| `packages/core` | Pure functions: VWAP, touch, settle, proof, API schemas |
| `packages/client` | Generated program client, LMSR quotes, transaction builders |
| `packages/config` | Every non-secret setting, in one file |
| `packages/db` | Postgres schema and migrations (Drizzle) |
| `programs/` | The Anchor program, its tests and build scripts |
| `docs/` | [Plan](docs/plan.md), [build spec](docs/spec.md), [deploy](docs/deploy-aws.md), [Blinks](docs/blinks.md), [for reviewers](docs/for-reviewers.md), measurements |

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
