// One locale everywhere: the server and the browser must render the same string.
const LOCALE = "en-US";

type Numeric = string | number;

/** Keeps a number on the same line as its unit. */
const NBSP = " ";

const usdCents = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdSmall = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  maximumSignificantDigits: 4,
});

const twoDecimals = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const oneDecimalPercent = new Intl.NumberFormat(LOCALE, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** A token price in USD. Under $1 it keeps four significant digits, so 0.00000123 stays readable. */
export function formatTokenPrice(value: Numeric): string {
  const n = Number(value);
  if (n === 0 || Math.abs(n) >= 1) return usdCents.format(n);
  return usdSmall.format(n);
}

/** A USDC amount with two decimals: "$25.00". A small non-zero amount never shows as zero. */
export function formatUsdc(value: Numeric): string {
  const n = Number(value);
  if (n > 0 && n < 0.005) return "<$0.01";
  return `$${twoDecimals.format(n)}`;
}

/**
 * An outcome price (0 to 1 USDC): "$0.33". A live price never shows as $1.00, since a token that
 * costs 1 USDC could not pay anything back. A small non-zero price never shows as zero.
 */
export function formatPrice(price: Numeric): string {
  const n = Number(price);
  if (n < 1 && n >= 0.995) return ">$0.99";
  if (n > 0 && n < 0.005) return "<$0.01";
  return `$${twoDecimals.format(n)}`;
}

/** A probability (0 to 1) as a whole percent. */
export function formatPercent(ratio: Numeric): string {
  const pct = Number(ratio) * 100;
  if (pct > 0 && pct < 0.5) return "<1%";
  if (pct < 100 && pct >= 99.5) return ">99%";
  return `${Math.round(pct)}%`;
}

/** A signed change, such as a candle's move: "+2.1%", "−15.0%". */
export function formatChange(ratio: number): string {
  const text = oneDecimalPercent.format(Math.abs(ratio));
  if (ratio > 0) return `+${text}`;
  if (ratio < 0) return `−${text}`;
  return text;
}

/** The K level as a target over the opening price: 5000 bps → "+50%". */
export function formatKLevel(kBps: number): string {
  return `+${kBps / 100}%`;
}

/** A market length: 14400 → "4 h". */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const min = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${min}${NBSP}min`;
  if (min === 0) return `${h}${NBSP}h`;
  return `${h}${NBSP}h ${min}${NBSP}min`;
}

/** Time left on a countdown. Seconds show only in the last hour. */
export function formatTimeLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}${NBSP}h ${min}${NBSP}min`;
  if (min > 0) return `${min}${NBSP}min ${sec}${NBSP}s`;
  return `${sec}${NBSP}s`;
}

/** A unix time as hh:mm on a 24-hour clock. Leave timeZone out to use the reader's own. */
export function formatClock(unixSeconds: number, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(unixSeconds * 1000);
}

/** A unix time as date and clock, for the Proof section: "Dec 4, 14:05". */
export function formatDateTime(unixSeconds: number, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(unixSeconds * 1000);
}

/** An address or hash cut to its ends: "7xKX…gAsU". */
export function shortAddress(value: string): string {
  if (value.length <= 10) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

const tokenCount = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** A number of outcome tokens with two decimals: "12.50". A small non-zero amount never shows as zero. */
export function formatTokenCount(value: Numeric): string {
  const n = Number(value);
  if (n > 0 && n < 0.005) return "<0.01";
  return tokenCount.format(n);
}
