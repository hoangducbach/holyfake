# CoinGecko WebSocket and price freshness, 2026-12-05

This file records what CoinGecko's documentation says about live prices, one measurement of the
WebSocket against a real pool, and the contract of the live price stream the api now serves.

Sources: every quote below was read through CoinGecko's docs MCP server
(`https://docs.coingecko.com/mcp`, tools `search_coingecko_api` and
`query_docs_filesystem_coingecko_api`) on 2026-12-05. No fact here comes from memory or from a
web fetch. The URL given for each quote is the public page of the file the MCP served.

## What the documentation says

### a. Endpoint, authentication, access and handshake

- Endpoint: `wss://stream.coingecko.com/v1`. Every channel page shows
  `wss://stream.coingecko.com/v1?x_cg_pro_api_key=YOUR_KEY` and adds "You can also pass the key as
  a header: `x-cg-pro-api-key: YOUR_KEY`"
  (https://docs.coingecko.com/websocket/onchainohlcv, section 1). The api sends the header, so the
  key is never in a URL.
- Plans: "Coingecko WebSocket is available for paid plan customers (Basic plan & above)"
  (https://docs.coingecko.com/websocket). Analyst and above get 10 sockets; Basic gets 5.
- Beta: "Currently in beta — excluded from the SLA" (https://docs.coingecko.com/websocket).
- Handshake: the server first sends `{"code":3000,"message":"Connection established","uuid":...}`
  and then `{"type":"welcome","sid":...}`. A channel `subscribe` command is answered with
  `{"type":"confirm_subscription","identifier":...}`. Setting pools is answered with
  `{"code":2000,"message":"Subscription successful for ..."}`
  (https://docs.coingecko.com/websocket/onchainohlcv, sections 1 to 3). So 3000 means connected
  and 2000 means a set or unset succeeded. The docs list no error codes and no close codes.

### b. Channels that can give a live onchain price

The index lists five channels (https://docs.coingecko.com/websocket). Four are onchain.

| Channel | Code | Keyed by | Price field | Update frequency the docs state |
| --- | --- | --- | --- | --- |
| `OnchainSimpleTokenPrice` | G1 | `network:token_address` | `p` (USD) | "As fast as ~1 second for actively traded tokens" |
| `OnchainTrade` | G2 | `network:pool_address` | `pu` (USD), per trade | "As fast as ~0.1 seconds for actively traded pools" |
| `OnchainOHLCV` | G3 | `network:pool_address` + interval + token side | `c`, close of the candle | "As fast as ~1 second for actively traded pools" |
| `OnchainPoolStats` | G5 | `network:pool_address` | none (buy and sell counts and volumes) | "about 7 seconds after a swap" |

Subscribe, set and unset, for each channel:

- G3 OnchainOHLCV (https://docs.coingecko.com/websocket/onchainohlcv). Subscribe:
  `{"command":"subscribe","identifier":"{\"channel\":\"OnchainOHLCV\"}"}`. Set pools:
  `{"command":"message","identifier":"{\"channel\":\"OnchainOHLCV\"}","data":"{\"network_id:pool_addresses\":[\"bsc:0x...\"],\"interval\":\"1m\",\"token\":\"base\",\"action\":\"set_pools\"}"}`.
  Unset: the same with `"action":"unset_pools"`. Unsubscribe the channel:
  `{"command":"unsubscribe","identifier":"{\"channel\":\"OnchainOHLCV\"}"}`. Intervals: `1s`,
  `1m`, `5m`, `15m`, `1h`, `2h`, `4h`, `8h`, `12h`, `1d`. Fields: `ch` (`G3`), `n` network, `pa`
  pool, `to` token side, `i` interval, `o` `h` `l` `c` USD prices, `v` USD volume, `t` "Candle open
  time, UNIX timestamp (s)". The page notes: "Each unique combination of interval and token for a
  given pool counts as a distinct subscription".
- G1 OnchainSimpleTokenPrice (https://docs.coingecko.com/websocket/onchainsimpletokenprice). Set:
  `"network_id:token_addresses":[...]`, `"action":"set_tokens"`; unset with `unset_tokens`. It
  "Returns data from the top pool of the specified token". Fields: `c` (`G1`), `n`, `ta`, `p` USD
  price, `pp` 24 h change, `m` market cap, `v` 24 h volume, `r` reserve, `tr` total reserve, `pa`
  the top pool, `t` last update (s).
- G2 OnchainTrade (https://docs.coingecko.com/websocket/onchaintrade). Pool-keyed like G3. One
  message per trade, with `pu` price in USD and `t` in milliseconds.
- G5 OnchainPoolStats (https://docs.coingecko.com/websocket/onchainpoolstats). Rolling stats, no
  price. Not useful for "price now".

Limits (https://docs.coingecko.com/websocket): "Max connections: 5 concurrent socket connections
on Basic plan, 10 on Analyst plan & above" and "Max subscriptions: 100 token or pool data
subscriptions per channel, per socket". The docs give no limit on channels per socket; all five
channels are open to every paid plan.

### c. Credit cost

"Credit charge: 0.1 credit per response returned, deducting from monthly API plan credits"
(https://docs.coingecko.com/websocket). The comparison table repeats "0.1 per response" for
WebSocket against "1 per call" for REST
(https://docs.coingecko.com/docs/data-delivery-methods, section "Plan Access"). The October 2025
changelog says the same (https://docs.coingecko.com/changelog, "WebSocket is now supported for
Self-serve API subscribers"). Our note of 0.1 credit per message is right. The docs do not say
whether handshake, confirmation and ping frames count as responses. The hub counts every text
frame it receives, which can only overestimate.

### d. Keep-alive and reconnection

"Server sends a ping every 10 seconds. If no pong is received within 20 seconds, the connection
is automatically closed. Ensure your WebSocket client responds to pings with pongs — most
libraries handle this automatically" (https://docs.coingecko.com/websocket, "Connection
Handling"). On deployments: "Your application should automatically reconnect on disconnection.
Use exponential backoff". The docs state no idle timeout.

### e. Does an OHLCV message carry the candle in progress, and how does a candle close?

The docs say only that `t` is the "Candle open time" and that updates come "as fast as ~1
second". They say nothing about a final or closed flag. So the earlier note that a message
carries the candle in progress was an inference. The measurement below answers it: each message
carries a candle in progress, no message marks a close, and old minutes keep getting corrections.

### f. `GET /onchain/networks/{network}/pools/multi/{addresses}`

"Supports up to **50 pool addresses** per request (Analyst plan or above)", and the page carries
`<CacheInfo paidRate="10 seconds" publicRate="60 seconds" />`: responses are cached 10 s on paid
plans (https://docs.coingecko.com/reference/pools-addresses). The resolver's `POOLS_PER_CALL = 50`
matches.

### g. Rate limits

The docs give no per-minute number for Analyst: "Paid plans: Rate limit depends on your plan"
(https://docs.coingecko.com/docs/errors-and-rate-limits). `GET /key` reports it
(https://docs.coingecko.com/reference/api-usage). Measured with our key on 2026-12-05 00:11 UTC:
`rate_limit_request_per_minute: 500`, `monthly_call_credit: 500000`,
`current_total_monthly_calls: 6355`. The docs do not say that WebSocket messages count against
the per-minute REST limit. They draw on the same monthly credits.

### Where our earlier notes were wrong or incomplete

- 0.1 credit per message: correct.
- `OnchainOHLCV` is not the only price channel. G1 (token price, from the token's top pool) and G2
  (one message per trade) also carry a USD price.
- The OHLCV "candle in progress" was unconfirmed by the docs; see the measurement.
- The docs describe pings as protocol pings. The measurement shows the server also sends a JSON
  text frame `{"type":"ping","message":<unix s>}` every 10 s, which counts as a frame we receive.

## Measured: one pool for 10 minutes

Measured, not from the docs. Pool `Bzc9NZfMqkXR6fz1DBph7BDf9BroyEf6pnzESP7v5iiw` (Fartcoin/SOL on
Solana, reference pool of open market `bd74325d-7f51-4b1a-a057-211046406ea6`). Window
2026-12-05 00:11:29 to 00:21:33 UTC. One socket, key sent as the `x-cg-pro-api-key` header, run
inside the resolver container with `ws` 8.23.1. G3 `OnchainOHLCV` (`1m`, `base`) ran for the whole
window. G1 `OnchainSimpleTokenPrice` for the same token ran alongside it for the first 240 s, to
compare the two. One run only: the rates depend on how busy the pool is.

Frames received: 173 in all.

| Frames | Count |
| --- | --- |
| G3 candle messages | 76 |
| G1 price messages (first 240 s) | 29 |
| JSON `{"type":"ping","message":<unix s>}` | 60 |
| `code 3000`, `welcome`, 2 `confirm_subscription`, 4 `code 2000` | 8 |

G3 messages per minute, over 10 minutes: 21, 6, 3, 3, 10, 1, 5, 10, 4, 13. Minimum 1, median 5.5,
maximum 21, mean 7.6. Gap between messages: median 2.9 s, 90th percentile 30 s, longest 44 s. 45 of
the 76 messages changed the close price. "As fast as ~1 second" holds only in bursts: the gap was
0.05 s at best.

In the same first 240 s, G3 sent 33 messages and G1 sent 29. 28 of the 29 G1 messages changed the
price. The first G1 `p` equalled the first G3 `c` to every digit, and G1's `pa` was our pool.

Candle close. No message marks a candle as closed. Each message carries the candle of its `t`,
in progress. A minute keeps receiving corrections after it ends: the 00:10 candle was last updated
185 s into the run (00:14:34) and the 00:11 candle at 00:15:50. 15 of the 76 messages were for an
older candle than one already received. Taking `c` from every message as "price now" would make the
price jump back, so the hub only takes the price from the newest minute.

Keep-alive. The server sent 60 protocol ping frames and, separately, the 60 JSON ping text frames,
both every 10 s. `ws` answered the protocol pings by itself. The JSON pings needed no answer: the
socket stayed open for the whole 600 s and closed with code 1000 when the script closed it.

Credits. `GET /key` read `current_total_monthly_calls` 6355 before and 6476 after (20 s after the
socket closed). The resolver's REST calls ran in the same window, and the resolver restarted inside
it, so the WebSocket's share of those 121 credits cannot be separated. Not verified: whether the JSON
pings and the handshake frames are charged. At the documented 0.1 credit per response:

- One watched pool: 7.6 messages a minute is 456 an hour, or about 46 credits a viewer-hour. More
  viewers of the same pool cost nothing extra. The busiest minute (21 messages) would be 126 credits
  an hour.
- The socket's JSON pings: 360 an hour, 36 credits an hour if they are charged, shared by all pools.
- So the 3,000-credit daily budget covers about 36 hours of one watched pool, or about 14 hours
  with 4 pools watched at once, at the measured rate.

Channel choice: G3 `OnchainOHLCV`. G1 cost about 12% fewer messages in the overlap and every G1
message changed the price, so per useful update G1 is a little cheaper. G3 wins anyway for this
app. It is keyed by pool, and a market is defined on its `referencePool`, the pool the resolver
prices and settles from. G1 is keyed by token and reports the token's top pool, which can differ
from `referencePool`. G3 also gives the 1-minute candle for the chart at no extra cost. G2
`OnchainTrade` sends one message per trade, which is more messages for the same price. G5 carries no
price.

Polling interval: `config.polling.priceSeconds` went from 60 to 15. The multi-pool endpoint is
cached 10 s on paid plans, so every 15 s call returns a fresh price, and the stored price is at most
about 25 s old instead of 70 s. Faster than 10 s would only fetch cached copies. The price job makes
one call for all pools (10 pools, 0.5 s a pass measured after the restart). At 15 s that is 4 calls
a minute against a measured limit of 500. It costs 5,760 credits a day instead of 1,440, about
117,000 more over the rest of December.

The live check after the change, 2026-12-05 00:23:15 to 00:24:47 UTC, same pool: 12 `price` events
with `source:"ws"` in 92 s, 30 upstream frames counted by the hub (3 credits), and the pool
unsubscribed and the socket closed 30 s after the stream closed.

## Contract: the live price stream for the web

The zod schemas live in `packages/core/src/api.ts`: `livePriceSchema`, `liveCandleSchema`,
`liveStatusSchema`, `liveEndSchema` (all four in `liveEventSchemas`, keyed by event name) and
`liveStatsSchema`.

### Endpoint

`GET /markets/:id/live` answers `text/event-stream`. CORS follows the rest of the API: only
`WEB_ORIGIN` (http://localhost:3000 locally). Use `new EventSource(`${API}/markets/${id}/live`)`.

Errors before the stream starts are JSON, as elsewhere:

- `400 invalid_id`, `404 not_found`.
- `409 market_closed`: the market is not open. Do not open a stream for it.
- `429 rate_limited` with `Retry-After`: more than 4 streams from one IP, or 200 in all. Show the
  polled `lastPrice` from `GET /markets/:id` instead.

### Events

Each event's `data` is JSON.

- `price` `{price, t, source}`: `price` is a decimal string in USD, `t` is unix seconds when the
  api received it, `source` is `"ws"` (live) or `"poll"` (the resolver's last price from
  Postgres). On open the stream sends the polled price at once, if the market has one.
- `candle` `{t, o, h, l, c, v}`: a 1-minute candle, live only. `t` is the minute's open time.
  Replace the candle that has the same `t`. CoinGecko keeps correcting a minute for up to about 4
  minutes after it ends, so a `candle` can carry an older `t` than the last one. No message marks a
  candle as closed. The `price` event already ignores those late corrections.
- `status` `{mode:"live"}` or `{mode:"poll", reason}`. Sent first and on every change. `reason` is
  `no_key`, `refused`, `budget_spent`, `pool_limit` or `connecting`. While `mode` is `poll`, the
  stream sends a new `price` with `source:"poll"` whenever the resolver stores one (it polls every
  15 s).
- `end` `{reason}`: `market_closed`, `max_duration` (30 minutes) or `server_closing`. The server
  closes the stream after it.
- Comment lines `: hb` every 15 s keep proxies from closing the stream. Ignore them.

### When to open and close

1. Open the stream on the market page when the market is open and `document.visibilityState` is
   `visible`.
2. Close it (`eventSource.close()`) when the tab becomes hidden, when the user leaves the page, and
   when the market's `closeTs` passes.
3. Reopen it when the tab becomes visible again and the market is still open.
4. On `end`, call `close()` at once: EventSource would otherwise reconnect by itself. After
   `max_duration`, reopen only if the tab is visible.

The server cannot see whether a tab is hidden. Each open stream holds the pool's upstream
subscription, and every upstream message costs credits. Closing the stream on a hidden tab is what
keeps a forgotten tab from spending the budget. `max_duration` caps the cost if the web misses a
case.

### Fallback

The page works without the stream. Show `lastPrice` and `priceUpdatedAt` from
`GET /markets/:id` first. Replace them with each `price` event. If the stream fails or answers
an error, keep the polled values and refresh `GET /markets/:id` as the page does today. Show the
source: a live price when `source` is `"ws"`, and the price's age otherwise.
