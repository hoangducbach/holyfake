import { config } from "@holyfake/config";
import { beforeEach, describe, expect, it } from "vitest";
import { type ChainOpener, type DiscoverDeps, runDiscover } from "./discover";
import { FakeSource, FakeStore, fakeMarket } from "./fakes";
import { candle, NOW, poolFacts, silentLog } from "./test-support";
import type { TokenInfo } from "./types";

const OPEN_TS = NOW - (NOW % 60) + 60;
const GOOD_INFO: TokenInfo = {
  symbol: "QI",
  name: "Quantum Inu",
  imageUrl: "https://img/qi.png",
  safety: { mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown" },
};

function candlesBefore(openTs: number, price = "0.001", n = 5) {
  return Array.from({ length: n }, (_, i) => candle(openTs - 60 * (n - i), price));
}

function trendingToken(source: FakeSource, token: string, pool = `${token}-pool`, extra = {}) {
  const p = poolFacts({ address: pool, baseToken: token, ...extra });
  source.trending.push(p);
  source.poolsByToken.set(token, [p]);
  source.infoByToken.set(token, GOOD_INFO);
  source.candlesByPool.set(pool, candlesBefore(OPEN_TS));
  return p;
}

let source: FakeSource;
let store: FakeStore;
let deps: DiscoverDeps;

beforeEach(() => {
  source = new FakeSource();
  store = new FakeStore();
  deps = {
    source,
    store,
    now: () => NOW,
    log: silentLog,
    market: { ...config.market, maxOpenMarkets: 20 },
  };
});

describe("runDiscover", () => {
  it("opens one market per K level and duration for a token that passes every filter (AC1)", async () => {
    trendingToken(source, "A");
    const summary = await runDiscover(deps);
    expect(summary.opened).toBe(6);
    expect(store.markets).toHaveLength(6);
    const first = store.markets[0];
    expect(first).toMatchObject({
      tokenAddress: "A",
      referencePool: "A-pool",
      p0: "0.001",
      openTs: OPEN_TS,
      closeTs: OPEN_TS + first!.durationSec,
    });
    expect(store.tokens.get("A")).toMatchObject({ symbol: "QI", name: "Quantum Inu" });
  });

  it("opens no market for a token whose reserve is under the threshold, and fetches nothing for it (AC12)", async () => {
    trendingToken(source, "A", "A-pool", { reserveUsd: "49999" });
    const summary = await runDiscover(deps);
    expect(store.markets).toHaveLength(0);
    expect(summary.rejected.reserve).toBe(1);
    expect(source.calls.tokenInfo).toEqual([]);
    expect(source.calls.candles).toEqual([]);
  });

  it("counts a token rejected by each pool filter under that filter", async () => {
    trendingToken(source, "Q", "q", { quoteToken: "Other" });
    trendingToken(source, "V", "v", { volumeH1Usd: "9999" });
    trendingToken(source, "Y", "y", { createdAtSec: NOW - 60 });
    const summary = await runDiscover(deps);
    expect(summary.rejected).toEqual({ quote_token: 1, volume: 1, pool_age: 1 });
    expect(store.markets).toHaveLength(0);
  });

  it("rejects a token with a live mint authority, a honeypot flag, or a bonding curve", async () => {
    trendingToken(source, "M");
    trendingToken(source, "H");
    trendingToken(source, "C");
    source.infoByToken.set("M", {
      ...GOOD_INFO,
      safety: { ...GOOD_INFO.safety, mint_authority: "yes" },
    });
    source.infoByToken.set("H", {
      ...GOOD_INFO,
      safety: { ...GOOD_INFO.safety, is_honeypot: true },
    });
    source.infoByToken.set("C", {
      ...GOOD_INFO,
      safety: { ...GOOD_INFO.safety, launchpad_details: { completed: false } },
    });
    const summary = await runDiscover(deps);
    expect(summary.rejected).toEqual({ authorities: 1, honeypot: 1, graduated: 1 });
    expect(store.markets).toHaveLength(0);
  });

  it("does not open a token whose safety field is absent, and counts the absence", async () => {
    trendingToken(source, "A");
    source.infoByToken.set("A", {
      ...GOOD_INFO,
      safety: { mint_authority: null, freeze_authority: "no", is_honeypot: "unknown" },
    });
    const summary = await runDiscover(deps);
    expect(store.markets).toHaveLength(0);
    expect(summary.rejected.authorities).toBe(1);
    expect(summary.absent.authorities).toBe(1);
  });

  it("treats two trending pools of one token as one token", async () => {
    const first = trendingToken(source, "A", "A-sol");
    const second = poolFacts({ address: "A-usdc", baseToken: "A", reserveUsd: "900000" });
    source.trending.push(second);
    source.poolsByToken.set("A", [first, second]);
    source.candlesByPool.set("A-usdc", candlesBefore(OPEN_TS, "0.002"));
    const summary = await runDiscover(deps);
    expect(summary.tokens).toBe(1);
    expect(source.calls.tokenInfo).toEqual(["A"]);
    expect(store.markets).toHaveLength(6);
    expect(store.markets.every((m) => m.referencePool === "A-usdc")).toBe(true);
    expect(store.markets[0]?.p0).toBe("0.002");
  });

  it("never lets open markets pass the cap", async () => {
    for (const t of ["A", "B", "C", "D", "E"]) trendingToken(source, t);
    const summary = await runDiscover(deps);
    expect(store.markets).toHaveLength(deps.market.maxOpenMarkets);
    expect(summary.opened).toBe(deps.market.maxOpenMarkets);
  });

  it("spreads a cap of 12 across ten tokens: +50%/4 h for each, then +50%/1 h for the first two", async () => {
    const tokens = Array.from({ length: 10 }, (_, i) => `T${i}`);
    for (const t of tokens) trendingToken(source, t);
    await runDiscover({ ...deps, market: { ...deps.market, maxOpenMarkets: 12 } });
    const opened = store.markets.map((m) => `${m.tokenAddress}:${m.kBps}:${m.durationSec}`);
    expect(opened).toHaveLength(12);
    expect(opened.filter((o) => o.endsWith(":5000:14400"))).toEqual(
      tokens.map((t) => `${t}:5000:14400`),
    );
    expect(opened.filter((o) => o.endsWith(":5000:3600"))).toEqual([
      "T0:5000:3600",
      "T1:5000:3600",
    ]);
  });

  it("stops fetching candidates once every free slot has a token", async () => {
    for (const t of ["A", "B", "C", "D"]) trendingToken(source, t);
    const summary = await runDiscover({ ...deps, market: { ...deps.market, maxOpenMarkets: 2 } });
    expect(source.calls.tokenPools).toEqual(["A", "B"]);
    expect(store.markets.map((m) => m.tokenAddress)).toEqual(["A", "B"]);
    expect(summary.capReached).toBe(true);
  });

  it("opens only what fits when some markets are already open", async () => {
    for (const t of ["A", "B", "C", "D"]) trendingToken(source, t);
    store.markets.push(
      ...Array.from({ length: 18 }, (_, i) =>
        fakeMarket({
          id: `old${i}`,
          tokenAddress: `old${i}`,
          referencePool: "x",
          k: "2",
          closeTs: NOW + 1000,
        }),
      ),
    );
    await runDiscover(deps);
    expect(store.markets).toHaveLength(20);
  });

  it("makes no duplicate market when it runs twice", async () => {
    trendingToken(source, "A");
    await runDiscover(deps);
    const second = await runDiscover({ ...deps, now: () => NOW + 30 });
    expect(second.opened).toBe(0);
    expect(store.markets).toHaveLength(6);
  });

  it("does not fetch pools or candles for a token that already has every market open", async () => {
    trendingToken(source, "A");
    await runDiscover(deps);
    source.calls.tokenPools.length = 0;
    source.calls.candles.length = 0;
    await runDiscover(deps);
    expect(source.calls.tokenPools).toEqual([]);
    expect(source.calls.candles).toEqual([]);
  });

  it("opens nothing when fewer than 3 candles precede open_ts", async () => {
    trendingToken(source, "A");
    source.candlesByPool.set("A-pool", candlesBefore(OPEN_TS, "0.001", 2));
    const summary = await runDiscover(deps);
    expect(store.markets).toHaveLength(0);
    expect(summary.noOpenPrice).toBe(1);
  });

  it("fetches token info once and reuses it for 24 hours", async () => {
    trendingToken(source, "A");
    await runDiscover(deps);
    expect(source.calls.tokenInfo).toEqual(["A"]);
    store.markets.length = 0;
    await runDiscover({ ...deps, now: () => NOW + 23 * 3600 });
    expect(source.calls.tokenInfo).toEqual(["A"]);
    store.markets.length = 0;
    await runDiscover({ ...deps, now: () => NOW + 25 * 3600 });
    expect(source.calls.tokenInfo).toEqual(["A", "A"]);
  });

  it("skips a token and carries on when CoinGecko has no info for it", async () => {
    trendingToken(source, "A");
    trendingToken(source, "B");
    source.infoByToken.set("A", null);
    const summary = await runDiscover(deps);
    expect(summary.infoMissing).toBe(1);
    expect(store.markets.every((m) => m.tokenAddress === "B")).toBe(true);
  });

  it("skips a token with no eligible reference pool", async () => {
    trendingToken(source, "A");
    source.poolsByToken.set("A", []);
    const summary = await runDiscover(deps);
    expect(summary.noReferencePool).toBe(1);
    expect(store.markets).toHaveLength(0);
  });

  describe("with chain writes on", () => {
    /** Opens on chain unless the token is in `failing`; records what it was asked. */
    function opener(
      failing: string[] = [],
      onOpen?: () => void,
    ): ChainOpener & { asked: string[] } {
      const asked: string[] = [];
      return {
        asked,
        minCreateWindowSec: 45,
        open: async (m) => {
          asked.push(`${m.tokenAddress}:${m.kBps}:${m.durationSec}:${m.openTs}`);
          onOpen?.();
          if (failing.includes(m.tokenAddress)) throw new Error("429 Too Many Requests");
          return {
            address: `chain-${m.tokenAddress}-${m.kBps}-${m.durationSec}`,
            mints: ["a", "b", "c"],
          };
        },
      };
    }
    // 59 s before open_ts: more than the 45 s create window, so no wait.
    const early = OPEN_TS - 59;

    it("stores a market only once its account is on chain, with its address", async () => {
      trendingToken(source, "A");
      const chain = opener();
      const summary = await runDiscover({ ...deps, now: () => early, chain });
      expect(summary.opened).toBe(6);
      expect(
        store.markets.every((m) => m.onchainAddress === `chain-A-${m.kBps}-${m.durationSec}`),
      ).toBe(true);
    });

    it("stores nothing for a market whose create failed, so it takes no slot", async () => {
      trendingToken(source, "A");
      trendingToken(source, "B");
      const summary = await runDiscover({
        ...deps,
        now: () => early,
        market: { ...deps.market, maxOpenMarkets: 2 },
        chain: opener(["A"]),
      });
      expect(store.markets.map((m) => m.tokenAddress)).toEqual(["B"]);
      expect(summary).toMatchObject({ opened: 1, chainErrors: 1 });
    });

    it("waits for the next minute when too little time is left before open_ts", async () => {
      trendingToken(source, "A");
      let clock = OPEN_TS - 20;
      const slept: number[] = [];
      const chain = opener();
      await runDiscover({
        ...deps,
        now: () => clock,
        sleep: async (ms) => {
          slept.push(ms);
          clock += ms / 1000;
        },
        chain,
      });
      expect(slept).toEqual([20_000]);
      expect(chain.asked[0]?.endsWith(`:${OPEN_TS + 60}`)).toBe(true);
      expect(store.markets[0]?.openTs).toBe(OPEN_TS + 60);
    });

    it("stops creating once open_ts has passed", async () => {
      trendingToken(source, "A");
      let clock = early;
      const chain = opener([], () => {
        clock += 20;
      });
      const summary = await runDiscover({ ...deps, now: () => clock, chain });
      expect(chain.asked).toHaveLength(3);
      expect(summary).toMatchObject({ opened: 3, missedWindow: 3 });
    });
  });
});
