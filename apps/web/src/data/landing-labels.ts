import { labels } from "./labels";

// Every string on the landing page. Outcome names come from labels.ts, so the page and the app
// speak the same words. Rules: one message one purpose, buttons say what they do, no internal names.

const name = labels.outcome.name;

export const landingLabels = {
  header: {
    home: "Holyfake home",
    nav: "Site",
    docs: "Docs",
    openApp: "Open markets",
  },

  hero: {
    badge: "Live on Solana devnet",
    titleHoly: "Holy pump…",
    titleFake: "or fake?",
    sub: "Call trending Solana memecoins. Long the pump, short the dump. Winning tokens pay $1.",
    primary: "Open markets",
    secondary: "Read the docs",
    note: "Test USDC only. No real money.",
    /** What the animated chart shows, for screen readers. */
    chartText:
      "A price chart: the price rips past the target, then either stays above it (Real pump) or falls back below it (Fake pump).",
    canvas: {
      target: "Target +50%",
      touched: "Touched",
      holy: "HOLY…",
      real: name("hold"),
      fake: name("fake"),
      change: (pct: number) => `${pct >= 0 ? "+" : ""}${Math.round(pct)}%`,
    },
  },

  ticker: [
    name("hold"),
    "HOLY…",
    name("fake"),
    "wen pump?",
    name("miss"),
    "closes, not wicks",
    name("touch"),
    "max loss = what you paid",
    "proof on chain",
  ],

  how: {
    title: "One pump. Three endings.",
    sub: "Each market: one token, one target, one deadline. Exactly one ending pays $1.",
    example: "Does it reach +50% in 1 hour, and stay there?",
    exampleLabel: "Example market",
    outcomes: {
      miss: "Never closes at the target",
      hold: "Hits the target and stays",
      fake: "Hits the target, ends below",
    },
    pays: "Pays $1",
    pumped: "Real pump + Fake pump. Pays $1 if it gets there at all.",
    dumpChance: "Fake pump ÷ Pumped = the chance it dumps if it gets there.",
  },

  features: {
    title: "Why it hits different",
    items: {
      liquidity: {
        title: "Always liquid",
        body: "An on-chain market maker quotes every outcome until the deadline.",
      },
      maxLoss: {
        title: "Max loss = what you paid",
        body: "No leverage, no liquidation.",
      },
      short: {
        title: "Short with no borrowing",
        body: "Buy Fake pump: a short on the pump, or insurance on your bag.",
      },
      closes: {
        title: "Closes, not wicks",
        body: "Touch counts only when a 1-minute candle closes at the target.",
      },
      settle: {
        title: "Fair settle price",
        body: "Volume-weighted average of the last 5 minutes.",
      },
      proof: {
        title: "Proof on chain",
        body: "Every result ships a proof file. Its sha256 lives on Solana.",
      },
    },
  },

  compare: {
    title: "Holyfake vs Polymarket",
    sub: "Different tools for different questions.",
    tableLabel: "Holyfake compared with Polymarket",
    colTopicLabel: "Topic",
    holyfake: "Holyfake",
    polymarket: "Polymarket",
    rows: [
      {
        id: "question",
        topic: "Question",
        holyfake: "Does this pump hold?",
        polymarket: "Will this event happen?",
      },
      {
        id: "outcomes",
        topic: "Outcomes",
        holyfake: "Three, on the price path",
        polymarket: "Two: Yes or No",
      },
      {
        id: "liquidity",
        topic: "Prices from",
        holyfake: "Automated market maker",
        polymarket: "Order book",
      },
      {
        id: "result",
        topic: "Result",
        holyfake: "Anyone can recompute it from CoinGecko candles",
        polymarket: "Human-run oracle",
      },
    ],
  },

  split: {
    title: "Split like Pendle, for pumps",
    sub: "Pendle splits yield. Holyfake splits the price path.",
    holyfake: {
      name: "Holyfake",
      source: "1 USDC",
      caption: "One always wins, so a set costs $1 and returns $1.",
    },
    pendle: {
      name: "Pendle",
      source: "1 yield asset",
      pt: "PT",
      ptName: "Principal",
      yt: "YT",
      ytName: "Yield",
      caption: "Principal and yield trade apart.",
    },
  },

  sponsors: {
    title: "Built with",
    solana: "Solana",
    solanaNote: "Runs on devnet",
    coingecko: "CoinGecko",
    coingeckoNote: labels.attribution.text,
    coingeckoHref: labels.attribution.href,
    opensInNewTab: "(opens in a new tab)",
  },

  cta: {
    title: "Spot a pump? Make the call.",
    primary: "Open markets",
    secondary: "Read the docs",
  },

  footer: {
    network: labels.shell.network,
    attribution: labels.attribution.text,
    attributionHref: labels.attribution.href,
    docs: "Docs",
    app: "Markets",
  },
} as const;

export type FeatureKey = keyof typeof landingLabels.features.items;
