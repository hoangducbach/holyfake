// Phase-1 mock data. Every market state appears at least once so each screen can be looked at.
// Times are built relative to `now`, so the mock stays live whenever the page is opened.
// Candles are generated first; P0, K, last price, touch time and settle price are derived from
// them the way the backend will (touch = a candle *close* at or above K; S = VWAP of the last 5).

import type {
  Candle,
  DurationSec,
  KBps,
  Market,
  OutcomePrices,
  Position,
  Proof,
  ProtocolConfig,
  Token,
} from "./types";

export const mockConfig: ProtocolConfig = { feeBps: 100, maxTradeUsdc: 500 };

type Waypoints = ReadonlyArray<readonly [fraction: number, ratioToP0: number]>;

type Spec = {
  id: string;
  token: Omit<Token, "address" | "imageUrl">;
  kBps: KBps;
  durationSec: DurationSec;
  p0: number;
  waypoints: Waypoints;
  prices: [miss: number, hold: number, fake: number];
  liquidityB: number;
  /** Seconds since open for an open market; seconds since close for a closed one. */
  offsetSec: number;
  /** A run of missing minutes, as candle indexes [from, to). */
  gap?: readonly [number, number];
  /** Minutes since the last price update, when the feed is stale. */
  staleMin?: number;
} & (
  | { state: "open" }
  | { state: "proposed" | "finalized" }
  | { state: "under_review"; reason: "gap" | "few_candles" }
  | { state: "voided" }
);

const specs: Spec[] = [
  {
    id: "wif-50-4h",
    token: { symbol: "WIF", name: "dogwifhat" },
    kBps: 5000,
    durationSec: 14400,
    p0: 1.832,
    waypoints: [
      [0, 1],
      [0.35, 1.14],
      [0.7, 1.2],
      [1, 1.17],
    ],
    prices: [0.58, 0.17, 0.25],
    liquidityB: 800,
    offsetSec: 80 * 60,
    state: "open",
  },
  {
    id: "bonk-25-1h",
    token: { symbol: "BONK", name: "Bonk" },
    kBps: 2500,
    durationSec: 3600,
    p0: 0.00001987,
    waypoints: [
      [0, 1],
      [0.45, 1.16],
      [0.75, 1.33],
      [1, 1.29],
    ],
    prices: [0.06, 0.43, 0.51],
    liquidityB: 600,
    offsetSec: 42 * 60,
    state: "open",
  },
  {
    id: "popcat-100-4h",
    token: { symbol: "POPCAT", name: "Popcat" },
    kBps: 10000,
    durationSec: 14400,
    p0: 0.3412,
    waypoints: [
      [0, 1],
      [0.5, 1.22],
      [1, 1.34],
    ],
    prices: [0.79, 0.08, 0.13],
    liquidityB: 800,
    offsetSec: 40 * 60,
    staleMin: 7,
    state: "open",
  },
  {
    id: "moodeng-50-1h",
    token: { symbol: "MOODENG", name: "Moo Deng" },
    kBps: 5000,
    durationSec: 3600,
    p0: 0.000412,
    waypoints: [
      [0, 1],
      [0.6, 1.05],
      [1, 1.09],
    ],
    prices: [0.66, 0.1, 0.24],
    liquidityB: 500,
    offsetSec: 19 * 60,
    state: "open",
  },
  {
    id: "fwog-25-4h",
    token: { symbol: "FWOG", name: "Fwog" },
    kBps: 2500,
    durationSec: 14400,
    p0: 0.0871,
    waypoints: [
      [0, 1],
      [0.4, 1.31],
      [0.7, 1.38],
      [1, 1.34],
    ],
    prices: [0.03, 0.64, 0.33],
    liquidityB: 800,
    offsetSec: 150 * 60,
    state: "open",
  },
  {
    id: "goat-50-1h",
    token: { symbol: "GOAT", name: "Goatseus Maximus" },
    kBps: 5000,
    durationSec: 3600,
    p0: 0.2214,
    waypoints: [
      [0, 1],
      [0.5, 1.62],
      [0.75, 1.46],
      [1, 1.31],
    ],
    prices: [0.02, 0.21, 0.77],
    liquidityB: 600,
    offsetSec: 4 * 60,
    state: "proposed",
  },
  {
    id: "pnut-25-1h",
    token: { symbol: "PNUT", name: "Peanut the Squirrel" },
    kBps: 2500,
    durationSec: 3600,
    p0: 0.1955,
    waypoints: [
      [0, 1],
      [0.4, 1.2],
      [0.6, 1.33],
      [1, 1.37],
    ],
    prices: [0.01, 0.93, 0.06],
    liquidityB: 600,
    offsetSec: 35 * 60,
    state: "finalized",
  },
  {
    id: "mew-50-4h",
    token: { symbol: "MEW", name: "cat in a dogs world" },
    kBps: 5000,
    durationSec: 14400,
    p0: 0.003871,
    waypoints: [
      [0, 1],
      [0.45, 1.6],
      [0.7, 1.3],
      [1, 1.12],
    ],
    prices: [0.02, 0.08, 0.9],
    liquidityB: 800,
    offsetSec: 120 * 60,
    state: "finalized",
  },
  {
    id: "chillguy-100-4h",
    token: { symbol: "CHILLGUY", name: "Just a chill guy" },
    kBps: 10000,
    durationSec: 14400,
    p0: 0.0412,
    waypoints: [
      [0, 1],
      [0.5, 1.42],
      [1, 1.22],
    ],
    prices: [0.95, 0.02, 0.03],
    liquidityB: 800,
    offsetSec: 50 * 60,
    state: "finalized",
  },
  {
    id: "giga-25-4h",
    token: { symbol: "GIGA", name: "Gigachad" },
    kBps: 2500,
    durationSec: 14400,
    p0: 0.02931,
    waypoints: [
      [0, 1],
      [0.6, 1.24],
      [1, 1.19],
    ],
    prices: [0.22, 0.3, 0.48],
    liquidityB: 800,
    offsetSec: 20 * 60,
    gap: [150, 163],
    state: "under_review",
    reason: "gap",
  },
  {
    id: "michi-50-1h",
    token: { symbol: "MICHI", name: "michi" },
    kBps: 5000,
    durationSec: 3600,
    p0: 0.0634,
    waypoints: [
      [0, 1],
      [0.5, 1.3],
      [1, 1.2],
    ],
    prices: [0.52, 0.17, 0.31],
    liquidityB: 500,
    offsetSec: 180 * 60,
    state: "voided",
  },
];

/** What I hold. Payout status is derived from the market's state, as the API will. */
const positionSpecs: Position[] = [
  { marketId: "bonk-25-1h", outcome: "hold", shares: "120", cost: "46.20", avgPrice: "0.385" },
  { marketId: "wif-50-4h", outcome: "fake", shares: "80", cost: "19.60", avgPrice: "0.245" },
  { marketId: "goat-50-1h", outcome: "fake", shares: "150", cost: "48.00", avgPrice: "0.32" },
  { marketId: "mew-50-4h", outcome: "fake", shares: "200", cost: "52.00", avgPrice: "0.26" },
  { marketId: "pnut-25-1h", outcome: "fake", shares: "60", cost: "21.00", avgPrice: "0.35" },
  { marketId: "chillguy-100-4h", outcome: "miss", shares: "90", cost: "70.20", avgPrice: "0.78" },
  { marketId: "giga-25-4h", outcome: "hold", shares: "40", cost: "18.00", avgPrice: "0.45" },
  { marketId: "michi-50-1h", outcome: "fake", shares: "100", cost: "29.00", avgPrice: "0.29" },
];

// ---------------------------------------------------------------------------------------------

function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const HEX = "0123456789abcdef";

function randomString(rand: () => number, alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[Math.floor(rand() * alphabet.length)];
  return out;
}

function interpolate(waypoints: Waypoints, fraction: number): number {
  for (let i = 1; i < waypoints.length; i++) {
    const [f1, r1] = waypoints[i] as readonly [number, number];
    const [f0, r0] = waypoints[i - 1] as readonly [number, number];
    if (fraction <= f1) return r0 + ((r1 - r0) * (fraction - f0)) / (f1 - f0);
  }
  return (waypoints[waypoints.length - 1] as readonly [number, number])[1];
}

const sig = (n: number) => String(Number(n.toPrecision(6)));

function buildCandles(spec: Spec, openTs: number, count: number): Candle[] {
  const rand = seededRandom(`${spec.id}:candles`);
  const candles: Candle[] = [];
  let prevClose = spec.p0;
  for (let i = 0; i < count; i++) {
    const base = spec.p0 * interpolate(spec.waypoints, count <= 1 ? 1 : i / (count - 1));
    const close = base * (1 + (rand() - 0.5) * 0.02);
    const open = prevClose;
    const high = Math.max(open, close) * (1 + rand() * 0.012);
    const low = Math.min(open, close) * (1 - rand() * 0.012);
    prevClose = close;
    if (spec.gap && i >= spec.gap[0] && i < spec.gap[1]) continue;
    candles.push({
      t: openTs + i * 60,
      o: sig(open),
      h: sig(high),
      l: sig(low),
      c: sig(close),
      v: String(Math.round(2000 + rand() * 18000)),
    });
  }
  return candles;
}

function vwap(candles: Candle[]): number {
  let pv = 0;
  let v = 0;
  for (const c of candles) {
    const typical = (Number(c.h) + Number(c.l) + Number(c.c)) / 3;
    pv += typical * Number(c.v);
    v += Number(c.v);
  }
  return v === 0 ? 0 : pv / v;
}

function toPrices([miss, hold, fake]: Spec["prices"]): OutcomePrices {
  return { miss: String(miss), hold: String(hold), fake: String(fake) };
}

function buildProof(spec: Spec, pool: string, closeTs: number): Proof {
  const rand = seededRandom(`${spec.id}:proof`);
  const limit = spec.durationSec / 60 + 10;
  return {
    proofUrl: `https://api.holyfake.example/proofs/${spec.id}.json`,
    proofHash: randomString(rand, HEX, 64),
    openProofHash: randomString(rand, HEX, 64),
    candlesUrl: `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&currency=usd&token=base&before_timestamp=${closeTs - 1}&limit=${limit}`,
    programId: randomString(rand, BASE58, 44),
    marketAddress: randomString(rand, BASE58, 44),
    vaultAddress: randomString(rand, BASE58, 44),
    proposeTx: randomString(rand, BASE58, 88),
  };
}

type Built = { market: Market; candles: Candle[] };

function build(spec: Spec, now: number): Built {
  const rand = seededRandom(`${spec.id}:ids`);
  const isOpen = spec.state === "open";
  const openTs = isOpen ? now - spec.offsetSec : now - spec.offsetSec - spec.durationSec;
  const closeTs = openTs + spec.durationSec;
  const count = isOpen ? Math.floor(spec.offsetSec / 60) : spec.durationSec / 60;
  const candles = buildCandles(spec, openTs, count);

  const k = spec.p0 * (1 + spec.kBps / 10000);
  const settle = vwap(candles.slice(-5));
  const touchCandle = candles.find((c) => Number(c.c) >= k);
  const touchedAt = touchCandle ? touchCandle.t + 60 : !isOpen && settle >= k ? closeTs : null;
  const last = candles[candles.length - 1];
  const prices = toPrices(spec.prices);
  const pool = randomString(rand, BASE58, 44);

  const base = {
    id: spec.id,
    token: { ...spec.token, address: randomString(rand, BASE58, 44), imageUrl: null },
    poolAddress: pool,
    p0: sig(spec.p0),
    k: sig(k),
    kBps: spec.kBps,
    durationSec: spec.durationSec,
    openTs,
    closeTs,
    touchedAt,
    lastPrice: last ? last.c : sig(spec.p0),
    priceUpdatedAt: now - (spec.staleMin ?? 0) * 60 - (isOpen ? 20 : spec.offsetSec),
    prices,
    dumpChance: String(Number(prices.fake) / (Number(prices.hold) + Number(prices.fake) || 1)),
    liquidityB: String(spec.liquidityB),
  };

  switch (spec.state) {
    case "open":
      return { market: { ...base, state: "open" }, candles };
    case "proposed":
    case "finalized": {
      const outcome = touchedAt === null ? "miss" : settle >= k ? "hold" : "fake";
      const proposedAt = closeTs + 120;
      return {
        market: {
          ...base,
          state: spec.state,
          settlement: {
            outcome,
            settlePrice: sig(settle),
            proposedAt,
            claimsOpenTs: spec.state === "proposed" ? now + 3 * 60 : proposedAt + 300,
            proof: buildProof(spec, pool, closeTs),
          },
        },
        candles,
      };
    }
    case "under_review":
      return {
        market: { ...base, state: "under_review", reviewSince: closeTs + 120, reason: spec.reason },
        candles,
      };
    case "voided":
      return {
        market: { ...base, state: "voided", closingPrices: prices, voidedAt: closeTs + 1800 },
        candles,
      };
  }
}

function buildAll(now: number): Built[] {
  return specs.map((s) => build(s, now));
}

/** Unix seconds, rounded down to the minute so a page renders the same data within a minute. */
export function mockNow(): number {
  return Math.floor(Date.now() / 60_000) * 60;
}

export function listMarkets(now: number): Market[] {
  return buildAll(now).map((b) => b.market);
}

export function getMarket(id: string, now: number): { market: Market; candles: Candle[] } | null {
  const spec = specs.find((s) => s.id === id);
  return spec ? build(spec, now) : null;
}

export function listPositions(now: number): Array<{ position: Position; market: Market }> {
  const markets = new Map(listMarkets(now).map((m) => [m.id, m]));
  return positionSpecs.flatMap((position) => {
    const market = markets.get(position.marketId);
    return market ? [{ position, market }] : [];
  });
}
