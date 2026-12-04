# Blinks: trading from a link

Every open market has a Solana Action URL. A wallet or Blink client that opens it shows the market and three buttons, and signs one unsigned `user_buy` transaction. The API never signs here and never uses the resolver key.

Spec followed: `@solana/actions-spec` 2.4 (https://github.com/solana-developers/solana-actions/tree/main/packages/actions-spec, docs at https://solana.com/docs/advanced/actions).

## Endpoints

| Route | Does |
|---|---|
| `GET /actions/markets/:id` | The Action: title, one-line description with prices, the token icon, and buttons Real pump, Fake pump, Never got there. Each has presets (5 and 10 USDC) and a custom amount with a number input. |
| `POST /actions/markets/:id/buy?outcome=hold\|fake\|miss&amount=<usdc>` | Body `{"account":"<wallet>"}`. Answers `{"type":"transaction","transaction":"<base64, unsigned>","message":"..."}`. |
| `OPTIONS` on both, and on `/actions.json` | CORS preflight. |
| `GET /actions.json` | Rules: the web path `/markets/*` maps to `/actions/markets/*`, and `/actions/**` maps to itself. |
| `GET /actions/icon.svg` | Icon used when a token has no usable image. |

Errors are a 4xx or 5xx status with `{"message":"..."}`: 404 unknown market, 410 `This market has closed.`, 409 not on chain yet or not open yet, 400 bad input, 429 rate limited, 503 chain or blockhash unreadable.

The transaction is: compute budget, idempotent creation of the wallet's USDC and outcome token accounts, then one `user_buy`. The wallet is fee payer and the only signer. The server finds the most tokens whose price plus fee is within the USDC amount, at the market's current state, and sets `max_cost` to that total plus 1% (`config.blinks.slippageBps`). The wallet can therefore pay up to 1% over the amount; the `message` says so. Amounts run from 1 to 100 USDC and may not exceed the on-chain per-trade limit. POST is limited to 10 per IP per minute, counted from the socket address.

Headers on every action route (any origin): `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET,POST,PUT,OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids`, `Access-Control-Expose-Headers: X-Action-Version, X-Blockchain-Ids`, `X-Action-Version: 2.4`, and `X-Blockchain-Ids: solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` (devnet). The rest of the API still allows only the web origin. Settings are in `config.blinks`.

## Try it

```sh
API=http://localhost:4000
ID=$(curl -s $API/markets | grep -o '"id":"[0-9a-f-]*"' | head -1 | cut -d'"' -f4)   # an open market
curl -si $API/actions/markets/$ID                      # the Action, with the CORS headers
curl -s -X POST "$API/actions/markets/$ID/buy?outcome=hold&amount=5" \
  -H 'content-type: application/json' -d '{"account":"<any wallet address>"}'
curl -si -X OPTIONS $API/actions.json
```

A correct POST answer has a `transaction` of about 1 KB base64 and a message such as `Buy 14.17 Real pump tokens of $X for about 5.00 USDC (at most 5.05 USDC if the price moves).` Decode it with `@solana/kit` (`getTransactionDecoder`, `decompileTransactionMessage`) to see the four instructions, or paste it into a simulator: it needs a funded fee payer and test USDC to succeed.

To open it in a client on a dev machine, use https://dial.to with `?action=solana-action:http://localhost:4000/actions/markets/<id>` (the page runs in your browser, so it can reach localhost; the client must also be set to devnet).

## Devnet

The spec text has no field for the cluster. The `@solana/actions` SDK defines `X-Blockchain-Ids` (a CAIP-2 chain id) and `X-Action-Version` response headers, and the clients that read them use the id to match the wallet's network. We send the devnet id. Clients that ignore the header assume mainnet and ask the wallet to sign for the wrong cluster, so test with a wallet on devnet.

## What a public Blink needs

This build does not have these, so a link on X will not expand into buttons yet.

1. A public HTTPS host for the API. Client rules require an absolute HTTPS URL; `localhost` is only reachable from your own browser.
2. `actions.json` at the root of the domain the link points to, with `Access-Control-Allow-Origin: *`. The API serves it at its own root. If the shared links use the web's domain (`/markets/<id>`), the web host must serve the same file, with `apiPath` pointing to the public API.
3. Registration. Clients such as Phantom and the X extension unfurl only registered domains. Dialect's registry is the usual one (https://docs.dialect.to/blinks/blinks-provider/blink-registry, reached from the Solana docs). Unregistered links still work on https://dial.to.
4. Icons must be absolute URLs of an SVG, PNG or WebP image. Token images come from CoinGecko; ones with another named type (`.jpg`) are replaced by `/actions/icon.svg`. The icon fallback and the links in the response use the host the request arrived on, so the API must see the public host (a proxy must pass `Host`).
5. Mainnet: the program, the test USDC and the 1 to 100 USDC range are devnet-only. A mainnet launch needs `config.blinks.blockchainId` set to the mainnet id (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`), real USDC, and a review of the fee payer rule: the wallet pays rent for its own token accounts.
