import type { Pick } from "./types";

// Every string a person reads. Words follow design-system/holyfake/MASTER.md section 5:
// internal names (MISS, HOLD, FAKE, TOUCH, LMSR, vault, program…) appear only in tooltips and Proof.

const outcomeName: Record<Pick, string> = {
  miss: "Never got there",
  hold: "Real pump",
  fake: "Fake pump",
  touch: "Pumped",
};

/** Pumped buys the same number of Real pump and Fake pump tokens. */
const tokensText = (amount: string, pick: Pick) =>
  pick === "touch"
    ? `${amount} Real pump + ${amount} Fake pump tokens`
    : `${amount} ${outcomeName[pick]} tokens`;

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
    docs: "Docs",
    connectWallet: "Connect wallet",
    darkMode: "Dark mode",
    network: "Runs on Solana devnet with test USDC.",
    skipToContent: "Skip to content",
  },

  outcome: {
    name: (pick: Pick) => outcomeName[pick],
    pays: (pick: Pick) =>
      ({
        miss: "Pays $1 if the price never closes at the target before the deadline.",
        hold: "Pays $1 if the price reaches the target and is still there at the deadline.",
        fake: "Pays $1 if the price reaches the target and is back below it at the deadline.",
        touch: "Real pump and Fake pump together. Pays $1 if the price reaches the target at all.",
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
    pricesHelp: "Each price is what one token costs. A winning token pays $1.",
    /** The one unit label for a group of prices shown without it. */
    pricesUnit: "Price per token",
    aboutPrices: "About prices",
    closingPrices: "Prices at close",
    priceNow: "Price now",
    /** Shown only while the price streams live. Nothing is shown on polled prices. */
    live: "Live",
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
    finalLabel: "Result",
    finalWhat: (pick: Pick) =>
      ({
        miss: "The price never closed at the target.",
        hold: "The price reached the target and stayed there.",
        fake: "The price reached the target, then fell back below it.",
        touch: "The price reached the target.",
      })[pick],
    finalBody: "This result is final. Winning tokens pay $1 each.",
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
    searchLabel: "Search",
    searchPlaceholder: "Token symbol or name",
    status: "Status",
    statusOpen: "Open",
    statusEnded: "Ended",
    statusAll: "All",
    touchedOnly: "Touched only",
    sort: "Sort by",
    sortClosing: "Closing soonest",
    sortNewest: "Newest",
    sortDumpHigh: "Highest dump chance",
    sortDumpLow: "Lowest dump chance",
    filters: "Filters",
    /** The Filters button's name on a small screen, with how many are set. */
    filtersAria: (n: number) => (n === 0 ? "Filters" : `Filters, ${n} set`),
    done: "Done",
    show: (count: number) => (count === 1 ? "Show 1 market" : `Show ${count} markets`),
    resultCount: (n: number) => (n === 1 ? "1 market" : `${n} markets`),
    clear: "Clear filters",
  },

  markets: {
    title: "Markets",
    subtitle: "Bet on whether a pump holds or dumps.",
    open: "Open now",
    closed: "Recently closed",
    emptyTitle: "No markets match these filters",
    emptyBody: (open: number) =>
      open === 1
        ? "1 market is open without these filters. Clear them to see it."
        : `${open} markets are open without these filters. Clear them to see them.`,
    emptyBodyNoneOpen: "Clear the filters to see every market.",
    noneOpenFiltered: "No open market matches right now.",
    noneTitle: "No markets yet",
    noneBody: "Markets show up here as soon as they open.",
    clearFilters: "Clear filters",
    showMore: (n: number) => `Show ${n} more`,
    loading: "Loading markets",
  },

  buy: {
    title: (pick: Pick) => `Buy ${outcomeName[pick]}`,
    pickLabel: "Outcome",
    amountLabel: "Amount",
    amountHelp: "In USDC.",
    errorRequired: "Enter an amount.",
    errorMin: "Enter at least $1.",
    errorBalance: (balance: string) => `You have ${balance}. Enter less, or get test funds.`,
    capped: "That is the most one trade can buy. You pay less than you entered.",
    tooSmall: "This amount buys no tokens. Enter more.",
    youGet: "You get",
    tokens: (amount: string, pick: Pick) => tokensText(amount, pick),
    youPay: "You pay",
    feeIncluded: (fee: string) => `Includes a ${fee} fee.`,
    atMost: (max: string) => `Never more than ${max}, even if the price moves first.`,
    getIfRight: (pick: Pick) => `If ${outcomeName[pick]} happens, you get`,
    priceNow: (price: string) => `Price now ${price}`,
    slippageLabel: "Price can move by",
    slippageHelp: "If the price moves more than this before your trade lands, nothing is bought.",
    slippage: (bps: number) => `${bps / 100}%`,
    loadingQuote: "Getting the latest price",
    cancel: "Cancel",
    connectWallet: "Connect wallet",
    sign: "Sign with wallet",
    notOpen: "Trading is not open for this market.",
    bought: (amount: string, pick: Pick) => `Bought ${tokensText(amount, pick)}`,
    boughtBody: (paid: string) => `You paid ${paid}. Your tokens are under My positions.`,
    priceMovedTitle: "The price moved",
    priceMovedBody: (newCost: string, limit: string) =>
      `Those tokens now cost ${newCost}, more than your limit of ${limit}, so nothing was bought. The numbers below are new; sign again if they suit you.`,
  },

  sell: {
    title: (pick: Pick) => `Sell ${outcomeName[pick]}`,
    amountLabel: "Tokens to sell",
    amountHelp: (held: string) => `You hold ${held}.`,
    errorRequired: "Enter how many tokens to sell.",
    errorMax: (held: string) => `You hold ${held}. Enter that or less.`,
    nothingBack: "This sells for nothing. Sell more tokens.",
    youGetAtLeast: "You get at least",
    quote: (net: string, fee: string) => `${net} at the price now, after a ${fee} fee.`,
    sold: (amount: string, pick: Pick) => `Sold ${amount} ${outcomeName[pick]} tokens`,
    soldBody: (got: string) => `You got ${got} back.`,
  },

  holding: {
    title: "Your tokens",
    tokens: (amount: string) => `${amount} tokens`,
    value: "Value",
    payoutIfWins: "Payout if it wins",
    valueHelp:
      "Tokens × the price now. Selling takes a fee and moves the price, so a sale pays a little less.",
    sell: "Sell",
    sellAria: (pick: Pick) => `Sell ${outcomeName[pick]}`,
  },

  pnl: {
    label: "PnL",
    /** For a screen reader, where the cell shows a dash. */
    unavailable: "PnL not available",
    loading: "Working out PnL",
    help: "Value now, plus what you got back from sales, minus what you paid, fees included. It shows only when every trade behind the position is known.",
  },

  sets: {
    title: "Sets",
    help: "A set is one token of each outcome: Never got there, Real pump and Fake pump. One of them always wins, so a set costs $1 and can go back for $1 until the result is in.",
    held: (sets: string) => `You hold ${sets} complete sets.`,
    amountLabel: "Number of sets",
    amountHelp: "Each set costs $1.",
    errorRequired: "Enter a number of sets.",
    errorMaxReturn: (sets: string) => `You hold ${sets} complete sets. Enter that or less.`,
    make: (usdc: string) => `Make sets for ${usdc}`,
    giveBack: (usdc: string) => `Return sets for ${usdc}`,
    made: (sets: string) => `Made ${sets} sets`,
    madeBody: (paid: string) => `You paid ${paid}.`,
    returned: (sets: string) => `Returned ${sets} sets`,
    returnedBody: (got: string) => `You got ${got} back.`,
  },

  trades: {
    title: "Transactions",
    listLabel: "Transactions in this market",
    loading: "Loading transactions",
    colTime: "Time",
    colTrader: "Trader",
    colAction: "Action",
    colTokens: "Tokens",
    colAmount: "Amount",
    you: "You",
    bought: "Bought",
    sold: "Sold",
    madeSets: "Made sets",
    returnedSets: "Returned sets",
    emptyTitle: "No transactions to show",
    emptyBody: "Trades in this market appear here as they happen.",
    newOne: "New",
    newMany: (count: number) => `${count} new`,
    /** `what` is the action and outcome, such as "Bought Real pump". */
    announceOne: (what: string, amount: string) => `New transaction: ${what} for ${amount}`,
    announceMany: (count: number) => `${count} new transactions`,
  },

  wallet: {
    connect: "Connect wallet",
    dialogTitle: "Connect a wallet",
    network: "Holyfake runs on Solana devnet with free test USDC. No real money is used.",
    noWallet:
      "No Solana wallet found in this browser. Install Phantom or Solflare, then reload this page.",
    connectFailed: "The wallet did not connect. Try again, or pick another wallet.",
    menu: (address: string) => `Wallet ${address}, show balances`,
    profileTitle: "Your wallet",
    devnet: "Devnet",
    solBalance: "SOL",
    usdcBalance: "Test USDC",
    loadingBalances: "Loading your balances",
    balancesUnavailable: "Balances could not load. They try again in a minute.",
    devnetNote: "Solana devnet with test USDC. No real money.",
    copy: "Copy address",
    copied: "Address copied",
    disconnect: "Disconnect",
    connectToSee: "Connect your wallet to see your positions.",
  },

  funds: {
    get: "Get test funds",
    lowTitle: "Your wallet is low on test funds",
    lowUsdc: "Trading takes test USDC. It is free on devnet.",
    lowSol: "Every transaction takes a little devnet SOL for fees.",
    sent: "Test funds sent",
    sentBody: (usdc: string, sol: string | null) =>
      sol
        ? `${usdc} and ${sol} are on their way to your wallet.`
        : `${usdc} is on its way to your wallet.`,
    rateLimited: "Test funds already sent",
    rateLimitedBody: (wait: string) => `You can ask again in ${wait}.`,
    off: "Test funds are switched off",
    offBody: "Try again later.",
    failed: "Test funds could not be sent",
    failedBody: "Try again in a minute.",
    solFaucet: "Open the Solana faucet",
  },

  tx: {
    viewTransaction: "View transaction",
    failure: {
      rejected: {
        title: "Nothing was sent",
        body: "You closed the wallet window. Sign again when you are ready.",
      },
      noUsdc: { title: "Not enough test USDC", body: "Get test funds, then try again." },
      noTokens: { title: "Not enough tokens", body: "Enter fewer tokens and try again." },
      noSol: {
        title: "Not enough SOL for fees",
        body: "Your wallet needs a little devnet SOL. Get test funds, then try again.",
      },
      priceMoved: {
        title: "The price moved",
        body: "Nothing was sent. Check the numbers and sign again.",
      },
      closed: {
        title: "Trading has stopped",
        body: "This market no longer takes trades. Nothing was sent.",
      },
      tradeLimit: { title: "Too large for one trade", body: "Enter a smaller amount." },
      notClaimable: {
        title: "Claims are not open yet",
        body: "Try again once the result is final.",
      },
      network: {
        title: "Can't reach Solana devnet",
        body: "Nothing was sent. Try again in a moment.",
      },
      unknown: {
        title: "The transaction did not go through",
        body: "Nothing was taken from your wallet. Try again.",
      },
    },
  },

  result: {
    title: "Result",
    claim: "Claim",
    claimAmount: (amount: string) => `Claim ${amount}`,
    claimRefund: (amount: string) => `Claim refund of ${amount}`,
    claimed: (amount: string) => `Claimed ${amount}`,
    claimedBody: "It is in your wallet now.",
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
    stillWaiting: "Open positions",
    lost: "Lost",
    marketsCount: (n: number) => (n === 1 ? "1 market" : `${n} markets`),
    upTo: (amount: string) => `Pays up to ${amount}`,
    lostSub: "Tokens that did not win",
    pnlSub: (known: number, all: number) =>
      known === all
        ? all === 1
          ? "1 position"
          : `${all} positions`
        : `${known} of ${all} positions`,
    loading: "Loading your positions",
    tableLabel: "Your positions",
    colMarket: "Market",
    colPick: "Outcome",
    colTokens: "Tokens",
    colValue: "Value",
    colPayout: "Payout",
    colPnl: "PnL",
    valueHelp:
      "Tokens × the price now, or the payout once the result is in. Selling takes a fee and moves the price, so a sale pays a little less.",
    payoutHelp: "What the tokens pay if they win: $1 each.",
    ifItWins: "if it wins",
    colStatus: "Status",
    colAction: "Action",
    statusClaimable: "Ready to claim",
    statusRefund: "Refund ready",
    statusOpen: (timeLeft: string) => `Open, ${timeLeft} left`,
    statusOpenNoTime: "Open",
    statusClosed: "Waiting for the result",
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
    siteCardAlt:
      "Holyfake: does this pump hold, or is it fake? Three results: never gets there, real pump, fake pump.",
    /** The card's headline, one per winning result. */
    heading: {
      fake: "I called the fake pump",
      hold: "I called the real pump",
      miss: "I said it would never get there",
    },
    cardSubtitle: (symbol: string, target: string) => `${symbol} · ${target}`,
    /** The odds and the amount are left out when they are not known. */
    imageAlt: (
      outcome: string,
      symbol: string,
      target: string,
      odds: string | null,
      amount: string | null,
    ) =>
      `Share card: ${symbol}, ${target}. Result: ${outcome}.${odds ? ` The market gave it ${odds}.` : ""}${amount ? ` Won ${amount}.` : ""}`,
    odds: "The market gave it",
    won: "Won",
    shareOnX: "Share on X",
    saveImage: "Save image",
    close: "Close",
    /** The draft post. `tag` is the symbol, as a $cashtag when it can be one. */
    postText: {
      fake: (tag: string, target: string) => `I called the fake pump on ${tag} (${target}).`,
      hold: (tag: string, target: string) => `I called the real pump on ${tag} (${target}).`,
      miss: (tag: string, target: string) => `${tag} never got to ${target}. I called it.`,
    },
    postOdds: (odds: string) => `The market gave it ${odds}.`,
    postTag: "#Holyfake",
    /** The market link's title and description when it is shared. */
    metaTitle: (symbol: string, target: string, outcome: string) =>
      `${symbol}, ${target}. Result: ${outcome}`,
    metaDescription: "Does the pump hold, or is it fake? Make your call.",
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

  pageError: {
    title: "This page stopped working",
    body: "Something on it broke. Your wallet and your tokens are fine. Try again, or go back to the markets.",
    tryAgain: "Try again",
  },

  common: {
    close: "Close",
    moreInfo: "More info",
  },
} as const;
