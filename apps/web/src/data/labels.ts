import type { Pick } from "./types";

// Every string a person reads. Words follow design-system/holyfake/MASTER.md section 5:
// internal names (MISS, HOLD, FAKE, TOUCH, LMSR, vault, program…) appear only in tooltips and Proof.

const outcomeName: Record<Pick, string> = {
  miss: "Never got there",
  hold: "Real pump",
  fake: "Fake pump",
  touch: "Pumped",
};

export const labels = {
  appName: "Holyfake",
  tagline: "Does this pump hold, or is it fake?",
  attribution: {
    text: "Data by CoinGecko API",
    href: "https://www.coingecko.com/en/api",
  },

  shell: {
    nav: "Main",
    markets: "Markets",
    positions: "My positions",
    connectWallet: "Connect wallet",
    darkMode: "Dark mode",
    network: "Runs on Solana devnet with test USDC.",
    skipToContent: "Skip to content",
  },

  outcome: {
    name: (pick: Pick) => outcomeName[pick],
    pays: (pick: Pick) =>
      ({
        miss: "Pays 1 USDC if the price never closes at the target before the deadline.",
        hold: "Pays 1 USDC if the price reaches the target and is still there at the deadline.",
        fake: "Pays 1 USDC if the price reaches the target and is back below it at the deadline.",
        touch:
          "Real pump and Fake pump together. Pays 1 USDC if the price reaches the target at all.",
      })[pick],
    buy: (pick: Pick) => `Buy ${outcomeName[pick]}`,
    buyShort: "Buy",
    about: (pick: Pick) => `About ${outcomeName[pick]}`,
  },

  market: {
    target: (kLevel: string, duration: string) => `${kLevel} in ${duration}`,
    question: (symbol: string, target: string, kLevel: string, duration: string) =>
      `Does ${symbol} reach ${target} (${kLevel}) within ${duration}, and stay there?`,
    deadline: "Deadline",
    dumpChanceSuffix: "chance it dumps if it gets there",
    dumpChanceHelp:
      "Fake pump ÷ (Real pump + Fake pump): how likely the market thinks a fall is, if the price reaches the target.",
    aboutDumpChance: "How this is worked out",
    prices: "Prices",
    pricesHelp: "Each price is what one token costs. A winning token pays 1 USDC.",
    aboutPrices: "About prices",
    closingPrices: "Prices at close",
    priceNow: "Price now",
    noPrice: "No price yet",
    targetPrice: "Target",
    openingPrice: "Opening price",
    settlePrice: "Settle price",
    kLevel: "Target over opening",
    kLevelValue: (kLevel: string, price: string) => `${kLevel}, ${price}`,
    left: "left",
    closesIn: "Closes in",
    closed: "Closed",
    touched: "Touched",
    touchedAt: (time: string) => `Touched the target at ${time}`,
    notTouched: "Has not touched the target",
    updatedAt: (time: string) => `Updated ${time}`,
    staleHelp: "The price feed is late. Prices may have moved.",
    openMarket: (symbol: string, target: string) => `${symbol} market, ${target}`,
    allMarkets: "All markets",
    title: "Market",
    loading: "Loading the market",
    notFoundTitle: "Market not found",
    notFoundBody: "It may have been removed. Pick another market from the list.",
    backToMarkets: "Back to markets",
  },

  state: {
    open: "Open",
    closed: "Closed",
    proposed: "Awaiting result",
    finalized: "Final",
    under_review: "Under review",
    voided: "Voided",
  },

  statePanel: {
    openTitle: "Open for trading",
    closedTitle: "Trading closed",
    waitingForResult: "Waiting for the result. It is usually in within 3 minutes.",
    proposedTitle: (outcome: string) => `Result: ${outcome}`,
    proposedBody: (time: string) =>
      `This result becomes final at ${time}, unless it is challenged. Claims open then.`,
    finalTitle: (outcome: string) => `Result: ${outcome}`,
    finalBody: "This result is final. Winning tokens pay 1 USDC each.",
    reviewTitle: "Under review",
    reviewBody: {
      gap: "The price data has a gap of 10 minutes or more, so the result is being checked by hand. Claims are paused until it is settled.",
      few_candles:
        "There were too few trades in the last 5 minutes to set a fair settle price, so the result is being checked by hand. Claims are paused until it is settled.",
      other: "The result is being checked by hand. Claims are paused until it is settled.",
    },
    voidedTitle: "Voided",
    voidedBody: "This market was cancelled after review. Each token pays back its price at close.",
    claimsOpenIn: "Claims open in",
  },

  chart: {
    title: "Price",
    region: (symbol: string) => `${symbol} price chart, 1-minute candles`,
    targetLine: "Target",
    openLine: "Opening price",
    legendUp: "Hollow candle: price went up",
    legendDown: "Filled candle: price went down",
    latest: (time: string, open: string, close: string, change: string) =>
      `Last candle, ${time}: opened at ${open}, closed at ${close} (${change}).`,
    noCandles: "No candles yet.",
    loading: "Loading the chart",
    unavailable: "The chart is not ready yet. It fills in as prices arrive.",
  },

  filters: {
    kLevel: "Target",
    duration: "Length",
    all: "All",
  },

  markets: {
    title: "Markets",
    subtitle: "Bet on whether a pump holds or dumps.",
    open: "Open now",
    closed: "Recently closed",
    emptyTitle: "No markets match",
    emptyBody: "Try another target or length.",
    showAll: "Show all markets",
    loading: "Loading markets",
  },

  buy: {
    title: (pick: Pick) => `Buy ${outcomeName[pick]}`,
    pickLabel: "Outcome",
    amountLabel: "Amount",
    amountHelp: (max: string) => `In USDC, from 1 to ${max}.`,
    errorRequired: "Enter an amount in USDC.",
    errorMin: "Enter at least 1 USDC.",
    errorMax: (max: string) => `Enter ${max} or less. That is the most one trade can buy.`,
    payAtMost: "You pay at most",
    feeIncluded: (fee: string) => `Includes a ${fee} fee.`,
    getIfRight: (pick: Pick) => `If ${outcomeName[pick]} happens, you get`,
    priceNow: (price: string) => `Price now ${price}`,
    cancel: "Cancel",
    connectWallet: "Connect wallet",
    sign: "Sign with wallet",
  },

  result: {
    title: "Result",
    claim: "Claim",
    claimAmount: (amount: string) => `Claim ${amount}`,
    claimRefund: (amount: string) => `Claim refund of ${amount}`,
    claimsOpenAt: (time: string) => `Claims open at ${time}.`,
    claimsPaused: "Claims are paused while the market is under review.",
    youWon: (amount: string) => `You can claim ${amount}.`,
    youLost: (pick: string) => `Your ${pick} tokens did not win.`,
    refund: (amount: string) => `You get back ${amount} at closing prices.`,
    proof: "Proof",
    proofIntro: "Everything needed to check this result yourself.",
    proofFile: "Proof file",
    candles: "Candle data",
    open: "Open",
    proofHash: "Proof hash (sha256)",
    openProofHash: "Opening proof hash",
    pool: "Pool",
    tokenMint: "Token mint",
    marketAccount: "Market account",
    vault: "Vault",
    program: "Program",
    proposeTx: "Result transaction",
    share: "Share",
  },

  positions: {
    title: "My positions",
    subtitle: "Claim winnings once a result is final.",
    readyToClaim: "Ready to claim",
    stillWaiting: "Still running",
    lost: "Lost",
    marketsCount: (n: number) => (n === 1 ? "1 market" : `${n} markets`),
    tableLabel: "Your positions",
    colMarket: "Market",
    colPick: "Your pick",
    colTokens: "Tokens",
    colPaid: "Paid",
    colPays: "Pays if right",
    colStatus: "Status",
    colAction: "Action",
    statusClaimable: "Ready to claim",
    statusRefund: "Refund ready",
    statusOpen: (timeLeft: string) => `Open, ${timeLeft} left`,
    statusOpenNoTime: "Open",
    statusChallenge: (time: string) => `Final at ${time}`,
    statusReview: "Under review",
    statusLost: "Did not win",
    emptyTitle: "No positions yet",
    emptyBody: "Buy an outcome on any open market and it shows up here.",
    browse: "Browse markets",
    view: "View market",
    viewMarket: (symbol: string) => `View ${symbol} market`,
  },

  share: {
    open: "Share",
    title: "Share your call",
    heading: "I called the fake pump",
    cardSubtitle: (symbol: string, target: string) => `${symbol} · ${target}`,
    imageAlt: (symbol: string, kLevel: string, odds: string, amount: string) =>
      `Share card: ${symbol} ${kLevel} was a fake pump. The market gave it ${odds}. Won ${amount}.`,
    odds: "The market gave it",
    won: "Won",
    shareOnX: "Share on X",
    close: "Close",
    postText: (symbol: string, kLevel: string, odds: string) =>
      `I called the fake pump on ${symbol} (${kLevel}). The market gave it ${odds}. #Holyfake`,
  },

  errors: {
    unreachableTitle: "Can't reach Holyfake right now",
    unreachableKeep: "Showing the last prices we have. We keep trying.",
    unreachableNone: "We could not load the markets. Check your connection and try again.",
    unreadableTitle: "Something went wrong on our side",
    unreadableKeep: "Showing the last prices we have. Try again in a moment.",
    unreadableNone: "We got an answer we could not read. Try again in a moment.",
    tryAgain: "Try again",
  },

  common: {
    close: "Close",
    moreInfo: "More info",
  },
} as const;
