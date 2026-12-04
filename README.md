# Holyfake

A prediction market on Solana for one question: does this pump hold, or is it fake?
Each market follows one token, one price level and one deadline. CoinGecko data decides the result.

Status: phase 0 (project skeleton). The plan is in [docs/plan.md](docs/plan.md).

## Run it

You need Docker only.

```sh
cp .env.example .env    # then set COINGECKO_API_KEY
docker compose up --build
```

Open http://localhost:3000. The API answers at http://localhost:4000/health.

## Layout

| Path                | What it is                                                             |
| ------------------- | ---------------------------------------------------------------------- |
| `apps/web`          | Next.js app (HeroUI v3, Tailwind 4)                                    |
| `apps/api`          | Hono API the web app reads                                             |
| `apps/resolver`     | Background process: opens markets, settles them from CoinGecko candles |
| `packages/config`   | `holyfake.config.ts` (every non-secret setting) and environment checks |
| `packages/core`     | Pure functions shared by all apps                                      |
| `docker/Dockerfile` | One file, one target per service                                       |

Settings that are not secret live in `packages/config/src/holyfake.config.ts`. Secrets live in `.env`, which is never committed.

## Checks

Node and pnpm run inside Docker, so the host needs neither.

```sh
docker build -f docker/Dockerfile --target deps -t holyfake-dev .
docker run --rm holyfake-dev pnpm test
docker run --rm holyfake-dev pnpm typecheck
docker run --rm holyfake-dev pnpm lint
```

## Measurements

`docker compose run --rm -v ./docs/measurements:/repo/docs/measurements resolver node --import tsx src/spikes/candle-density.ts` checks whether 1-minute candles of trending Solana pools have gaps. Results go to `docs/measurements/`.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
