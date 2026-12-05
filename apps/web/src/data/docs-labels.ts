import { labels } from "./labels";

// Every string on /docs. Product words come from labels.ts, so the docs and the app never differ.
// Numbers (fee, limits, targets, times) come from packages/config/src/holyfake.config.ts.
// Example numbers in pictures are made up and say so.

const o = labels.outcome.name;

export const docsSections = [
  { id: "start", nav: "Start", title: "Start in four steps" },
  { id: "outcomes", nav: "Outcomes", title: "One market, three outcomes" },
  { id: "card", nav: "Market card", title: "Read a market card" },
  { id: "position", nav: "Positions", title: "Your position" },
  { id: "result", nav: "Result", title: "How the result is decided" },
  { id: "maths", nav: "The maths", title: "The maths" },
  { id: "lifecycle", nav: "Lifecycle", title: "From open to final" },
  { id: "glossary", nav: "Glossary", title: "Words to know" },
] as const;

export type DocsSectionId = (typeof docsSections)[number]["id"];

export const docsLabels = {
  title: "How Holyfake works",
  subtitle: "Pick a market, buy an outcome, get paid $1 per winning token.",
  navLabel: "On this page",
  jumpLabel: "Jump to",

  lead: {
    start: "Free test money. Nothing here is real.",
    outcomes: "Every market ends in exactly one of three outcomes. Each token pays $1 if it wins.",
    card: "Each market card shows the same four things.",
    position: "You hold tokens. The most you can lose is what you paid.",
    result: "The result comes from 1-minute candles and nothing else.",
    maths: "Every number on screen comes from these formulas.",
    lifecycle: "A market is in one state at a time.",
    glossary: "Six words, one line each.",
  },

  start: {
    stepOf: (n: number) => `Step ${n}`,
    steps: [
      { title: "Connect", text: "Use a wallet set to devnet." },
      { title: "Get funds", text: "Test USDC and a little SOL, free." },
      { title: "Pick a market", text: "Choose a token, a target and a length." },
      { title: "Buy", text: "Pick an outcome, enter an amount, sign." },
    ],
    connect: labels.shell.connectWallet,
    devnet: labels.wallet.devnet,
    getFunds: labels.funds.get,
    usdc: labels.wallet.usdcBalance,
    sol: labels.wallet.solBalance,
    amount: labels.buy.amountLabel,
    amountExample: "$10",
    fee: labels.buy.feeIncluded("1%"),
    maxTrade: "Up to $100 per trade.",
    sign: labels.buy.sign,
    exampleToken: "TOKEN",
  },

  outcomes: {
    pays: labels.outcome.pays,
    name: o,
    pumpedIs: "Pumped is both pump outcomes at once.",
    plus: "+",
    equals: "=",
    winTag: "Pays $1",
    pathLabel: (pick: "miss" | "hold" | "fake") =>
      ({
        miss: "Price path: stays below the target until the deadline.",
        hold: "Price path: reaches the target and is still there at the deadline.",
        fake: "Price path: reaches the target, then falls back below it by the deadline.",
      })[pick],
    svgTarget: "Target",
    svgDeadline: "Deadline",
    svgStart: "Start",
    pumpedLabel: "Pumped = Real pump + Fake pump",
  },

  card: {
    token: "TOKEN",
    tokenName: "Example token",
    target: labels.market.target("+50%", "4 h"),
    dump: "40%",
    dumpSuffix: labels.market.dumpChanceSuffix,
    pricesUnit: labels.market.pricesUnit,
    prices: { miss: "$0.40", hold: "$0.36", fake: "$0.24" },
    closesIn: labels.market.closesIn,
    timeLeft: "2 h 14 min",
    exampleNote: "Example numbers.",
    notes: [
      {
        title: "Target",
        text: "The price must close at +50% over the opening price within 4 h.",
      },
      {
        title: "Dump chance",
        text: "If it gets there, how likely it falls back: Fake pump ÷ (Real pump + Fake pump).",
      },
      { title: "Prices", text: "What one token costs. A winning token pays $1." },
      { title: "Time left", text: "Trading stops at the deadline." },
    ],
    cardLabel: "Example market card with four parts marked 1 to 4.",
  },

  position: {
    paid: "You paid",
    hold: "You hold",
    paidValue: "$10",
    holdValue: "25 Real pump tokens",
    exampleNote: "Example numbers. The 1% fee is left out.",
    wins: "If Real pump wins",
    loses: "If it does not",
    payout: "Payout",
    pnl: "PnL",
    winPayout: "$25",
    winPnl: "+$15",
    losePayout: "$0",
    losePnl: "−$10",
    noLiquidationTitle: "No liquidation",
    noLiquidationText: "You can lose at most what you paid. Nothing else is ever taken.",
    exitsTitle: "Three ways out",
    exits: [
      { title: labels.holding.sell, text: "Before the deadline. You get the price now." },
      { title: "Return a set", text: "Before the result. One of each outcome back for $1." },
      { title: labels.result.claim, text: "After the result is final. $1 per winning token." },
    ],
    setsTitle: labels.sets.title,
    setsText: "One of each outcome is always worth $1, because one of them always wins.",
    setCost: "$1",
    setBack: "⇄",
  },

  result: {
    touchTitle: "Reaching the target",
    touchText: "A 1-minute candle must close at or above the target. A wick does not count.",
    counts: "Counts",
    notCounts: "Does not count",
    closeAbove: "Closes above the target",
    wickOnly: "Only the wick is above",
    svgTarget: "Target",
    svgClose: "Close",
    svgWick: "Wick",
    candleCase: (counts: boolean) =>
      counts
        ? "A candle that closes above the target line: counts."
        : "A candle with a wick above the target line but a close below it: does not count.",
    settleTitle: labels.market.settlePrice,
    settleText: "The volume-weighted average price of the last 5 minutes before the deadline.",
    settleAt: "Settle price at or above the target: Real pump. Below it: Fake pump.",
    reviewTitle: labels.state.under_review,
    reviewText: "10 minutes or more of missing candles. A person checks it by hand.",
    proofTitle: labels.result.proof,
    proofText:
      "The candles and a sha256 fingerprint of the proof file go on chain. Anyone can check.",
    sha: "sha256",
    gapLabel: "10+ min",
    barsLabel: "1-minute candles, the last 5 highlighted.",
    gapBarsLabel: "1-minute candles with a gap of 10 minutes or more.",
    last5: "Last 5 minutes",
    deadline: labels.market.deadline,
    flow: {
      reach: "Touched?",
      settle: "Settle price",
      outcome: "Outcome",
    },
    outcomeIf: [
      { when: "Never closed at the target", pick: "miss" as const },
      { when: "Touched, settle price at or above", pick: "hold" as const },
      { when: "Touched, settle price below", pick: "fake" as const },
    ],
  },

  maths: {
    items: {
      dump: {
        title: "Dump chance",
        label:
          "Dump chance equals Fake pump price divided by the sum of Real pump price and Fake pump price.",
        lhs: "Dump chance",
        fake: o("fake"),
        real: o("hold"),
        meaning: "How likely a fall is, if the price reaches the target.",
      },
      sum: {
        title: "Prices add up to $1",
        label: "The prices of the three outcomes add up to 1 dollar.",
        meaning: "Never got there, Real pump and Fake pump share one dollar.",
        barLabel: "Prices of the three outcomes, adding up to $1",
      },
      settle: {
        title: labels.market.settlePrice,
        label:
          "Settle price equals the sum over the last five minutes of volume times the average of high, low and close, divided by the sum of volume.",
        lhs: "Settle price",
        meaning: "The average of each candle's high, low and close, weighted by its volume (v).",
      },
      payout: {
        title: "Payout and PnL",
        labelPayout: "Payout equals winning tokens times 1 dollar.",
        labelPnl: "PnL equals payout minus cost.",
        one: "$1",
        payout: "Payout",
        winning: "Winning tokens",
        pnl: "PnL",
        cost: "Cost",
        meaningPayout: "Each winning token pays $1. A losing token pays $0.",
        meaningPnl: "Positive: you made money. Negative: you lost, never more than the cost.",
      },
    },
    curious: {
      trigger: "For the curious",
      intro:
        "Prices come from a logarithmic market scoring rule (LMSR). It always quotes a price, so you can trade at any time.",
      price: {
        title: "Price of an outcome",
        label:
          "The price of outcome i equals e to the power of q i over b, divided by the sum over all outcomes j of e to the power of q j over b.",
        meaning: "q is how many tokens of an outcome are out there. b is the liquidity.",
      },
      cost: {
        title: "Cost of a trade",
        label: "The cost of a trade equals C of q after minus C of q before.",
        labelC:
          "C of q equals b times the natural log of the sum over outcomes of e to the power of q i over b.",
        meaning: "You pay the change in C. Bigger trades move the price more.",
      },
    },
    symbols: { before: "before", after: "after" },
  },

  lifecycle: {
    flowLabel: "Market states, left to right.",
    deadline: "Deadline",
    toResult: "Result in about 2 to 3 minutes",
    toFinal: "5 minutes later. Claims open.",
    reviewTitle: "If the data is not clean",
    reviewText:
      "Claims pause until a person settles it. A voided market pays back the closing price of each token.",
    toVoid: "After review",
  },

  glossary: [
    { term: "PnL", text: "Profit or loss: payout minus what you paid." },
    {
      term: "Payout",
      text: "What your tokens pay once the result is final: $1 per winning token.",
    },
    {
      term: "Liquidity",
      text: "The money behind the prices. More of it, and a trade moves the price less.",
    },
    { term: "Slippage", text: labels.buy.slippageHelp },
    { term: "Set", text: "One token of each outcome. Costs $1, returns $1 until the result." },
    {
      term: labels.market.settlePrice,
      text: "The average price of the last 5 minutes. It decides Real pump or Fake pump.",
    },
  ],

  cta: { markets: labels.positions.browse, text: "Ready? Pick a market." },
} as const;
