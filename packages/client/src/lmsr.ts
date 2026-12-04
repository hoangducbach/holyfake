/**
 * Three-outcome LMSR, a line-by-line port of programs/programs/holyfake/src/lmsr.rs to BigInt.
 *
 * Same units as the program: q and b in micro-units (6 decimals), Q64.64 fixed point for prices and
 * costs, and the same rounding (a buy pays ceil(ΔC + EPS), a sell returns floor(ΔC − EPS)). BigInt
 * never overflows, and the program never overflows on inputs inside its bounds, so for those inputs
 * every function here returns exactly what the program computes. The quote of a trade is therefore
 * the program's charge, not an estimate; slippage tolerance only covers other trades landing first.
 */
import type { OutcomeIndex } from "./pda";

/** Net outcome tokens issued per outcome, MISS, HOLD, FAKE, in micro-tokens. */
export type Q = readonly [bigint, bigint, bigint];

/** What a quote needs from a market and the config. */
export interface LmsrState {
  q: Q;
  /** Liquidity in micro-USDC. */
  b: bigint;
  /** Trading fee in basis points, from the on-chain Config. */
  feeBps: number;
}

export const Q64_ONE = 1n << 64n;
/** floor(ln 2 · 2^64). */
const LN2 = 0xb172_17f7_d1cf_79abn;
/** Safety margin added to a buy and taken off a sell: 2^-10 micro-USDC. */
const EPS = 1n << 54n;
export const B_MIN = 1_000_000n;
export const B_MAX = 1_000_000_000_000n;
export const Q_MAX = 1n << 60n;
const I64_MAX = (1n << 63n) - 1n;
const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;
const EXP_CUTOFF = 45n << 64n;
const RECIP: readonly bigint[] = Array.from({ length: 41 }, (_, n) =>
  n === 0 ? 0n : Q64_ONE / BigInt(n),
);

const mulQ64 = (a: bigint, b: bigint): bigint => (a * b) >> 64n;
const recip = (n: number): bigint => RECIP[n] as bigint;

function outOfRange(what: string): never {
  throw new RangeError(`LMSR input out of range: ${what}`);
}

/** e^(-x) for x ≥ 0, both Q64. */
function expNeg(x: bigint): bigint {
  if (x >= EXP_CUTOFF) return 0n;
  const k = x / LN2;
  const r = x - k * LN2;
  let even = Q64_ONE;
  let odd = 0n;
  let term = Q64_ONE;
  for (let n = 1; n < RECIP.length; n++) {
    term = mulQ64(mulQ64(term, r), recip(n));
    if (term === 0n) break;
    if (n % 2 === 1) odd += term;
    else even += term;
  }
  return (even - odd) >> k;
}

/** ln(y) for y in [1, 4], both Q64. */
function ln(input: bigint): bigint {
  if (input < Q64_ONE || input > 4n * Q64_ONE) outOfRange("ln");
  let y = input;
  let k = 0n;
  while (y >= 2n * Q64_ONE) {
    y >>= 1n;
    k += 1n;
  }
  const z = ((y - Q64_ONE) << 64n) / (y + Q64_ONE);
  const z2 = mulQ64(z, z);
  let sum = z;
  let power = z;
  for (let j = 3; j < RECIP.length; j += 2) {
    power = mulQ64(power, z2);
    if (power === 0n) break;
    sum += mulQ64(power, recip(j));
  }
  return 2n * sum + k * LN2;
}

function checkInputs(q: Q, b: bigint): void {
  if (b < B_MIN || b > B_MAX) outOfRange(`b = ${b}`);
  for (const x of q) if (x < -Q_MAX || x > Q_MAX) outOfRange(`q = ${x}`);
}

/** Largest qᵢ. A loop, because Math.max does not take bigint. */
function maxOf(q: Q): bigint {
  let m = q[0];
  for (const x of q) if (x > m) m = x;
  return m;
}

/** exp((qᵢ − m)/b) in Q64; the largest is exactly one. */
function expTerms(q: Q, b: bigint): [bigint, bigint, bigint] {
  const m = maxOf(q);
  return q.map((qi) => {
    const gap = m - qi;
    if (gap === 0n) return Q64_ONE;
    if (gap >= 45n * b) return 0n;
    return expNeg((gap << 64n) / b);
  }) as [bigint, bigint, bigint];
}

/** C(q) in signed Q64 micro-USDC. */
export function lmsrCost(q: Q, b: bigint): bigint {
  checkInputs(q, b);
  const s = expTerms(q, b).reduce((a, x) => a + x, 0n);
  return (maxOf(q) << 64n) + b * ln(s);
}

/** Prices in Q64, each rounded down, so their sum is at most one. Order MISS, HOLD, FAKE. */
export function lmsrPrices(q: Q, b: bigint): [bigint, bigint, bigint] {
  checkInputs(q, b);
  const e = expTerms(q, b);
  const inv = U128_MAX / e.reduce((a, x) => a + x, 0n);
  return e.map((ei) => mulQ64(ei, inv)) as [bigint, bigint, bigint];
}

/** A Q64 fraction as a decimal string with `digits` decimals, rounded down: "0.333333". */
export function formatPrice(price: bigint, digits = 6): string {
  const scaled = (price * 10n ** BigInt(digits)) >> 64n;
  const whole = scaled / 10n ** BigInt(digits);
  const frac = (scaled % 10n ** BigInt(digits)).toString().padStart(digits, "0");
  return `${whole}.${frac}`;
}

function ceilMicro(x: bigint): bigint {
  const whole = (x + (Q64_ONE - 1n)) >> 64n;
  if (whole < 0n || whole > U64_MAX) outOfRange("cost");
  return whole;
}

function floorMicro(x: bigint): bigint {
  if (x <= 0n) return 0n;
  const whole = x >> 64n;
  if (whole > U64_MAX) outOfRange("return");
  return whole;
}

function shifted(q: Q, outcome: OutcomeIndex, delta: bigint): [bigint, bigint, bigint] {
  const out = [...q] as [bigint, bigint, bigint];
  const next = out[outcome] + delta;
  if (next < -Q_MAX || next > Q_MAX) outOfRange(`q after trade = ${next}`);
  out[outcome] = next;
  return out;
}

function checkAmount(amount: bigint): void {
  // The program refuses 0 (ZeroAmount) and amounts that do not fit i64.
  if (amount <= 0n || amount > I64_MAX) outOfRange(`amount = ${amount}`);
}

/** ceil(usdc · feeBps / 10 000), as the program charges it. */
export function fee(usdc: bigint, feeBps: number): bigint {
  return (usdc * BigInt(feeBps) + 9_999n) / 10_000n;
}

/** USDC the treasury puts into a new market: C(0) = b·ln 3, rounded up. */
export function subsidy(b: bigint): bigint {
  return ceilMicro(lmsrCost([0n, 0n, 0n], b) + EPS);
}

export interface BuyQuote {
  /** LMSR cost into the vault, micro-USDC. */
  cost: bigint;
  /** Fee into the fee vault. */
  fee: bigint;
  /** What the buyer pays: cost + fee. Pass it (plus slippage) as `max_cost`. */
  total: bigint;
  /** q after the trade. */
  q: [bigint, bigint, bigint];
}

export interface SellQuote {
  /** LMSR value out of the vault before the fee. */
  gross: bigint;
  fee: bigint;
  /** What the seller receives: gross − fee. Pass it (minus slippage) as `min_return`. */
  net: bigint;
  q: [bigint, bigint, bigint];
}

export function quoteBuy(state: LmsrState, outcome: OutcomeIndex, amount: bigint): BuyQuote {
  checkAmount(amount);
  const next = shifted(state.q, outcome, amount);
  let diff = lmsrCost(next, state.b) - lmsrCost(state.q, state.b);
  if (diff < 0n) diff = 0n;
  const cost = ceilMicro(diff + EPS);
  const f = fee(cost, state.feeBps);
  return { cost, fee: f, total: cost + f, q: next };
}

/** A sell whose `net` is 0 is refused by the program; check `net > 0n` before offering it. */
export function quoteSell(state: LmsrState, outcome: OutcomeIndex, amount: bigint): SellQuote {
  checkAmount(amount);
  const next = shifted(state.q, outcome, -amount);
  const gross = floorMicro(lmsrCost(state.q, state.b) - lmsrCost(next, state.b) - EPS);
  const f = fee(gross, state.feeBps);
  return { gross, fee: f, net: gross - f, q: next };
}

export interface PumpedQuote {
  hold: BuyQuote;
  fake: BuyQuote;
  total: bigint;
  q: [bigint, bigint, bigint];
}

/** "Pumped" (TOUCH): `amount` HOLD, then `amount` FAKE from the state the first buy leaves. */
export function quoteBuyPumped(state: LmsrState, amount: bigint): PumpedQuote {
  const hold = quoteBuy(state, 1, amount);
  const fake = quoteBuy({ ...state, q: hold.q }, 2, amount);
  return { hold, fake, total: hold.total + fake.total, q: fake.q };
}

/** `max_cost` for a buy quoted at `total`: total · (1 + bps/10 000), rounded up. */
export function maxCostWithSlippage(total: bigint, slippageBps: number): bigint {
  return (total * BigInt(10_000 + slippageBps) + 9_999n) / 10_000n;
}

/** `min_return` for a sell quoted at `net`: net · (1 − bps/10 000), rounded down. */
export function minReturnWithSlippage(net: bigint, slippageBps: number): bigint {
  return (net * BigInt(10_000 - slippageBps)) / 10_000n;
}
