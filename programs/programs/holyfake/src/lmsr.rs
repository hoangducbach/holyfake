//! Three-outcome LMSR in Q64.64 fixed point.
//!
//! Units. Token amounts and `b` are base units of a 6-decimal token
//! (micro-USDC, micro-tokens). A `Q64` value is `real × 2^64`, held in u128
//! (unsigned) or i128 (signed). Costs are signed Q64 micro-USDC.
//!
//! Cost function in the stable form `C(q) = m + b · ln Σ exp((qᵢ − m) / b)`
//! with `m = max qᵢ`. Every exponent is ≤ 0, so `exp` only ever sees
//! `[0, 45]` negated, and `ln` only sees `S ∈ [1, 3]`.
//!
//! Rounding. A buy pays `ceil(ΔC + EPS)` and a sell returns
//! `floor(ΔC − EPS)`, both measured on the same computed `C`. `EPS` is far
//! above the arithmetic error of `C`, so a buy never pays less than the exact
//! LMSR cost and a sell never returns more. Because both sides use one
//! computed `C`, the vault holds at least `C(q) + sets` after every trade,
//! and `C(q) ≥ max qᵢ` by construction, whatever the approximation error.

pub const ONE: u128 = 1 << 64;

/// floor(ln 2 · 2^64). Checked against a 60-digit reference in tests.
pub const LN2: u128 = 0xB172_17F7_D1CF_79AB;

/// Safety margin added to a buy and taken off a sell: 2^-10 micro-USDC.
/// The measured worst error of `cost` over random q and b is about 1e-6
/// micro-USDC (tests/lmsr.rs), roughly 1000 times below this margin.
pub const EPS: i128 = 1 << 54;

/// Liquidity bounds in micro-USDC: 1 USDC ..= 1,000,000 USDC.
pub const B_MIN: u64 = 1_000_000;
pub const B_MAX: u64 = 1_000_000_000_000;

/// Bound on |qᵢ| so that `m << 64` and every sum stay inside i128.
pub const Q_MAX: i64 = 1 << 60;

/// exp(-x) underflows Q64 for x ≥ 45 (e^-45 · 2^64 < 1).
const EXP_CUTOFF: u128 = 45 << 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LmsrError {
    /// An input is outside the bounds above, or a result overflowed.
    OutOfRange,
}

/// floor(2^64 / n) for n in 0..=40, used to divide by small integers with a
/// multiply instead of a u128 division (u128 division is slow on SBF).
const RECIP: [u128; 41] = {
    let mut t = [0u128; 41];
    let mut n = 1;
    while n < 41 {
        t[n] = ONE / n as u128;
        n += 1;
    }
    t
};

#[inline(always)]
fn mul_q64(a: u128, b: u128) -> u128 {
    // Callers keep both factors ≤ 2^64, so the product fits in u128.
    (a * b) >> 64
}

/// e^(-x) for x ≥ 0, both Q64.
pub fn exp_neg(x: u128) -> u128 {
    if x >= EXP_CUTOFF {
        return 0;
    }
    // x = k·ln2 + r with r ∈ [0, ln2); e^-x = 2^-k · e^-r.
    let k = x / LN2;
    let r = x - k * LN2;
    // Alternating Taylor series of e^-r; every term is ≤ 1, so products fit.
    let mut even = ONE;
    let mut odd = 0u128;
    let mut term = ONE;
    let mut n = 1;
    while n < RECIP.len() {
        term = mul_q64(mul_q64(term, r), RECIP[n]);
        if term == 0 {
            break;
        }
        if n % 2 == 1 {
            odd += term;
        } else {
            even += term;
        }
        n += 1;
    }
    (even - odd) >> k
}

/// ln(y) for y ≥ 1, both Q64. Callers pass y ∈ [1, 3].
pub fn ln(y: u128) -> Result<u128, LmsrError> {
    if y < ONE || y > 4 * ONE {
        return Err(LmsrError::OutOfRange);
    }
    let mut y = y;
    let mut k = 0u128;
    while y >= 2 * ONE {
        y >>= 1;
        k += 1;
    }
    // ln y = 2·atanh(z), z = (y − 1)/(y + 1) ∈ [0, 1/3).
    let z = ((y - ONE) << 64) / (y + ONE);
    let z2 = mul_q64(z, z);
    let mut sum = z;
    let mut power = z;
    let mut j = 3;
    while j < RECIP.len() {
        power = mul_q64(power, z2);
        if power == 0 {
            break;
        }
        sum += mul_q64(power, RECIP[j]);
        j += 2;
    }
    Ok(2 * sum + k * LN2)
}

fn check_inputs(q: &[i64; 3], b: u64) -> Result<(), LmsrError> {
    if !(B_MIN..=B_MAX).contains(&b) || q.iter().any(|&x| !(-Q_MAX..=Q_MAX).contains(&x)) {
        return Err(LmsrError::OutOfRange);
    }
    Ok(())
}

/// The three terms exp((qᵢ − m)/b) in Q64; the largest is exactly `ONE`.
fn exp_terms(q: &[i64; 3], b: u64) -> [u128; 3] {
    let m = q.iter().copied().max().unwrap_or(0);
    let mut out = [0u128; 3];
    for (o, &qi) in out.iter_mut().zip(q.iter()) {
        // m − qᵢ < 2^63 because |qᵢ| ≤ Q_MAX.
        let gap = (m as i128 - qi as i128) as u128;
        *o = if gap == 0 {
            ONE
        } else if gap >= 45 * b as u128 {
            0
        } else {
            exp_neg((gap << 64) / b as u128)
        };
    }
    out
}

/// C(q) in signed Q64 micro-USDC.
pub fn cost(q: &[i64; 3], b: u64) -> Result<i128, LmsrError> {
    check_inputs(q, b)?;
    let m = q.iter().copied().max().unwrap_or(0);
    let s: u128 = exp_terms(q, b).iter().sum();
    let tail = (b as u128)
        .checked_mul(ln(s)?)
        .ok_or(LmsrError::OutOfRange)?;
    ((m as i128) << 64)
        .checked_add(tail as i128)
        .ok_or(LmsrError::OutOfRange)
}

/// Prices pᵢ in Q64, each rounded down, so Σ pᵢ ≤ ONE.
pub fn prices(q: &[i64; 3], b: u64) -> Result<[u128; 3], LmsrError> {
    check_inputs(q, b)?;
    let e = exp_terms(q, b);
    let s: u128 = e.iter().sum();
    // floor(2^128 / S) ≤ 2^64 because S ≥ ONE.
    let inv = u128::MAX / s;
    Ok(e.map(|ei| mul_q64(ei, inv)))
}

/// Q64 micro-USDC rounded up to whole micro-USDC.
fn ceil_micro(x: i128) -> Result<u64, LmsrError> {
    let whole = (x + (ONE as i128 - 1)) >> 64;
    u64::try_from(whole).map_err(|_| LmsrError::OutOfRange)
}

/// Q64 micro-USDC rounded down to whole micro-USDC, never below zero.
fn floor_micro(x: i128) -> Result<u64, LmsrError> {
    if x <= 0 {
        return Ok(0);
    }
    u64::try_from(x >> 64).map_err(|_| LmsrError::OutOfRange)
}

fn shifted(q: &[i64; 3], outcome: usize, delta: i64) -> Result<[i64; 3], LmsrError> {
    let mut out = *q;
    out[outcome] = out[outcome]
        .checked_add(delta)
        .filter(|v| (-Q_MAX..=Q_MAX).contains(v))
        .ok_or(LmsrError::OutOfRange)?;
    Ok(out)
}

/// USDC a buyer pays for `amount` of `outcome`, rounded up; and the new q.
pub fn buy(q: &[i64; 3], b: u64, outcome: usize, amount: u64) -> Result<(u64, [i64; 3]), LmsrError> {
    let delta = i64::try_from(amount).map_err(|_| LmsrError::OutOfRange)?;
    let next = shifted(q, outcome, delta)?;
    let diff = cost(&next, b)?.checked_sub(cost(q, b)?).ok_or(LmsrError::OutOfRange)?.max(0);
    Ok((ceil_micro(diff + EPS)?, next))
}

/// USDC a seller receives for `amount` of `outcome`, rounded down; and the new q.
pub fn sell(q: &[i64; 3], b: u64, outcome: usize, amount: u64) -> Result<(u64, [i64; 3]), LmsrError> {
    let delta = i64::try_from(amount).map_err(|_| LmsrError::OutOfRange)?;
    let next = shifted(q, outcome, -delta)?;
    let diff = cost(q, b)?.checked_sub(cost(&next, b)?).ok_or(LmsrError::OutOfRange)?;
    Ok((floor_micro(diff - EPS)?, next))
}

/// Subsidy the treasury puts in at creation: C(0) = b·ln 3, rounded up.
pub fn subsidy(b: u64) -> Result<u64, LmsrError> {
    ceil_micro(cost(&[0; 3], b)? + EPS)
}
