import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { AuthenticationError, Coingecko } from "@coingecko/coingecko-typescript";
import { config } from "@holyfake/config";
import { buildPoolRow, selectPools, summarize } from "./candle-density-rows";

const NETWORK = "solana";
const WINDOW_MINUTES = 240;
const EXTRA_CANDLES = 10;

const apiKey = process.env.COINGECKO_API_KEY;
if (!apiKey) {
  console.error("COINGECKO_API_KEY is not set");
  process.exit(1);
}

const client = new Coingecko({ proAPIKey: apiKey });
let apiCalls = 0;

async function run(): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const closeTs = nowSec - (nowSec % 60);
  const openTs = closeTs - WINDOW_MINUTES * 60;

  apiCalls++;
  const trending = await client.onchain.networks.trendingPools.getNetwork(NETWORK, {
    include: "base_token,quote_token",
    duration: "1h",
  });
  const selected = selectPools(trending.data.slice(0, 20), config.market, nowSec);
  console.log(`trending pools: ${trending.data.length}, passing filters: ${selected.length}`);

  const rows = [];
  for (const pool of selected) {
    apiCalls++;
    const ohlcv = await client.onchain.networks.pools.ohlcv.getTimeframe("minute", {
      network: NETWORK,
      pool_address: pool.address,
      aggregate: "1",
      currency: "usd",
      token: "base",
      limit: WINDOW_MINUTES + EXTRA_CANDLES,
      before_timestamp: closeTs,
    });
    rows.push(buildPoolRow(pool, ohlcv.data.attributes.ohlcv_list, openTs, closeTs));
  }

  console.table(
    rows.map((r) => ({
      pool: r.name,
      address: r.address,
      reserveUsd: Math.round(r.reserveUsd),
      volumeH1Usd: Math.round(r.volumeH1Usd),
      candles: `${r.candlesFound}/${r.candlesExpected}`,
      longestGapMin: r.longestGapMinutes,
    })),
  );

  const summary = summarize(rows, config.settle.reviewGapMinutes);
  console.log(
    `${summary.poolsWithReviewGap} of ${summary.poolsMeasured} pools have a gap >= ${summary.reviewGapMinutes} minutes. API calls: ${apiCalls}`,
  );

  const result = {
    generatedAt: new Date(nowSec * 1000).toISOString(),
    network: NETWORK,
    window: { openTs, closeTs, minutes: WINDOW_MINUTES },
    filters: {
      minReserveUsd: config.market.minReserveUsd,
      minVolumeH1Usd: config.market.minVolumeH1Usd,
      minPoolAgeSec: config.market.minPoolAgeSec,
    },
    trendingPoolsReturned: trending.data.length,
    apiCalls,
    summary,
    pools: rows,
  };
  const dir = fileURLToPath(new URL("../../../../docs/measurements/", import.meta.url));
  const file = `${dir}candle-density-${result.generatedAt.slice(0, 10)}.json`;
  await mkdir(dir, { recursive: true });
  await writeFile(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`wrote ${file}`);
}

run().catch((error: unknown) => {
  if (error instanceof AuthenticationError) {
    console.error("CoinGecko rejected the key");
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
});
