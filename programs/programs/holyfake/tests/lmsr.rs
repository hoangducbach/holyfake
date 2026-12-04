//! LMSR fixed point against a 60-digit BigInt reference.

use holyfake::lmsr::{self, B_MAX, B_MIN, EPS, LN2, ONE, Q_MAX};
use num_bigint::BigInt;

const DIGITS: u32 = 60;

fn scale() -> BigInt {
    BigInt::from(10u8).pow(DIGITS)
}

fn q64_to_ref(v: i128) -> BigInt {
    (BigInt::from(v) * scale()) >> 64
}

/// e^(-x) for x ≥ 0, scaled by 10^60.
fn exp_neg_ref(x: &BigInt) -> BigInt {
    let s = scale();
    let whole: BigInt = x / &s;
    if whole > BigInt::from(200u8) {
        return BigInt::from(0u8); // e^-200 < 10^-86
    }
    let frac = x - &whole * &s;
    let series = |f: &BigInt| {
        let mut term = s.clone();
        let mut sum = s.clone();
        let mut k = 1u32;
        loop {
            term = -(&term * f) / &s / k;
            if term == BigInt::from(0) {
                return sum;
            }
            sum += &term;
            k += 1;
        }
    };
    let mut out = series(&frac);
    let e_inv = series(&s);
    let n: u32 = whole.try_into().unwrap();
    for _ in 0..n {
        out = &out * &e_inv / &s;
    }
    out
}

/// ln(y) for y ∈ [1, 4], scaled by 10^60.
fn ln_ref(y: &BigInt) -> BigInt {
    let s = scale();
    let z = (y - &s) * &s / (y + &s);
    let z2 = &z * &z / &s;
    let mut sum = z.clone();
    let mut power = z;
    let mut k = 3u32;
    loop {
        power = &power * &z2 / &s;
        let t = &power / k;
        if t == BigInt::from(0) {
            return 2 * sum;
        }
        sum += t;
        k += 2;
    }
}

/// C(q) in micro-USDC, scaled by 10^60.
fn cost_ref(q: &[i64; 3], b: u64) -> BigInt {
    let s = scale();
    let m = *q.iter().max().unwrap();
    let sum: BigInt = q
        .iter()
        .map(|&qi| exp_neg_ref(&(BigInt::from(m - qi) * &s / b)))
        .sum();
    BigInt::from(m) * &s + BigInt::from(b) * ln_ref(&sum)
}

/// Absolute value of a reference-scaled number, in micro-USDC as f64.
fn to_f64(v: &BigInt) -> f64 {
    let s = scale();
    let whole: BigInt = v / &s;
    let frac: BigInt = v - &whole * &s;
    let whole: i128 = whole.try_into().unwrap();
    let frac: i128 = (frac / BigInt::from(10u8).pow(DIGITS - 30)).try_into().unwrap();
    whole as f64 + frac as f64 / 1e30
}

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn range(&mut self, lo: u64, hi: u64) -> u64 {
        lo + self.next() % (hi - lo + 1)
    }
    /// Log-uniform in [1, 2^bits].
    fn log(&mut self, bits: u32) -> u64 {
        let k = self.range(0, bits as u64) as u32;
        self.range(1u64 << k.saturating_sub(1), 1u64 << k)
    }
    fn b(&mut self) -> u64 {
        let b = self.log(40);
        b.clamp(B_MIN, B_MAX)
    }
    fn q(&mut self, bits: u32) -> i64 {
        let v = self.log(bits) as i64;
        if self.next() % 4 == 0 {
            -v
        } else {
            v
        }
    }
}

#[test]
fn ln2_constant_is_floor_of_ln2() {
    let ln2 = ln_ref(&(2 * scale()));
    let expected: u128 = ((ln2 << 64usize) / scale()).try_into().unwrap();
    assert_eq!(LN2, expected);
}

#[test]
fn exp_neg_is_within_32_ulp() {
    let mut rng = Rng(1);
    let mut worst = 0i128;
    for i in 0..3_000u64 {
        let x: u128 = if i < 50 { (i as u128) << 64 } else { (rng.next() as u128) % (46u128 << 64) };
        let got = lmsr::exp_neg(x) as i128;
        let want: i128 = ((exp_neg_ref(&q64_to_ref(x as i128)) << 64usize) / scale()).try_into().unwrap();
        worst = worst.max((got - want).abs());
    }
    println!("exp_neg worst error: {worst} ulp of 2^-64");
    assert!(worst <= 32);
}

#[test]
fn ln_is_within_32_ulp() {
    let mut rng = Rng(2);
    let mut worst = 0i128;
    for i in 0..3_000u64 {
        let y: u128 = if i < 3 { ((i + 1) as u128) << 64 } else { ONE + (rng.next() as u128 % (2 * ONE)) };
        let got = lmsr::ln(y).unwrap() as i128;
        let want: i128 = ((ln_ref(&q64_to_ref(y as i128)) << 64usize) / scale()).try_into().unwrap();
        worst = worst.max((got - want).abs());
    }
    println!("ln worst error: {worst} ulp of 2^-64");
    assert!(worst <= 32);
    assert_eq!(lmsr::ln(ONE).unwrap(), 0);
}

#[test]
fn cost_matches_reference_far_below_eps() {
    let mut rng = Rng(3);
    let mut worst = 0f64;
    for _ in 0..3_000 {
        let b = rng.b();
        let bits = rng.range(1, 59) as u32;
        let q = [rng.q(bits), rng.q(bits), rng.q(bits)];
        let got = q64_to_ref(lmsr::cost(&q, b).unwrap());
        let err = to_f64(&(got - cost_ref(&q, b))).abs();
        worst = worst.max(err);
    }
    let eps = EPS as f64 / ONE as f64;
    println!("cost worst error: {worst:e} micro-USDC (EPS = {eps:e})");
    assert!(worst < eps / 16.0);
}

#[test]
fn buy_never_underpays_and_sell_never_overpays() {
    let mut rng = Rng(4);
    let tiny = 2.0 * EPS as f64 / ONE as f64;
    for _ in 0..2_000 {
        let b = rng.b();
        let bits = rng.range(1, 44) as u32;
        let q = [rng.q(bits), rng.q(bits), rng.q(bits)];
        let i = rng.range(0, 2) as usize;
        let amount = rng.log(40);

        let (paid, after) = lmsr::buy(&q, b, i, amount).unwrap();
        let exact = to_f64(&(cost_ref(&after, b) - cost_ref(&q, b)));
        assert!(paid as f64 >= exact, "buy underpays: paid {paid}, exact {exact}");
        assert!((paid as f64) < exact + 1.0 + tiny, "buy rounds up more than 1: {paid} vs {exact}");

        let (got, after) = lmsr::sell(&q, b, i, amount).unwrap();
        let exact = to_f64(&(cost_ref(&q, b) - cost_ref(&after, b)));
        assert!(got as f64 <= exact, "sell overpays: got {got}, exact {exact}");
        assert!(got as f64 > exact - 1.0 - tiny, "sell rounds down more than 1: {got} vs {exact}");
    }
}

#[test]
fn prices_sum_to_one_and_match_reference() {
    let mut rng = Rng(5);
    for _ in 0..2_000 {
        let b = rng.b();
        let bits = rng.range(1, 50) as u32;
        let q = [rng.q(bits), rng.q(bits), rng.q(bits)];
        let p = lmsr::prices(&q, b).unwrap();
        let sum: u128 = p.iter().sum();
        assert!(sum <= ONE, "prices sum above 1");
        assert!(ONE - sum < ONE / 1_000_000, "prices sum below 1 - 1e-6");

        let m = *q.iter().max().unwrap();
        let e: Vec<BigInt> = q
            .iter()
            .map(|&qi| exp_neg_ref(&(BigInt::from(m - qi) * scale() / b)))
            .collect();
        let total: BigInt = e.iter().sum();
        for (pi, ei) in p.iter().zip(e.iter()) {
            let want = to_f64(&(ei * scale() / &total));
            let got = *pi as f64 / ONE as f64;
            assert!((got - want).abs() < 1e-15, "price {got} vs {want}");
        }
    }
}

#[test]
fn fresh_market_prices_are_one_third_and_subsidy_is_b_ln3() {
    for b in [B_MIN, 100_000_000, 12_345_678_901, B_MAX] {
        let p = lmsr::prices(&[0; 3], b).unwrap();
        assert_eq!(p[0], p[1]);
        assert_eq!(p[1], p[2]);
        assert!((p[0] as f64 / ONE as f64 - 1.0 / 3.0).abs() < 1e-15);

        let exact = to_f64(&cost_ref(&[0; 3], b));
        assert_eq!(lmsr::subsidy(b).unwrap(), exact.ceil() as u64, "b = {b}");
    }
}

#[test]
fn cost_and_buy_price_are_monotonic() {
    let mut rng = Rng(6);
    for _ in 0..2_000 {
        let b = rng.b();
        let bits = rng.range(1, 44) as u32;
        let q = [rng.q(bits), rng.q(bits), rng.q(bits)];
        let i = rng.range(0, 2) as usize;
        let small = rng.log(30);
        let large = small + rng.log(30);

        let (c_small, _) = lmsr::buy(&q, b, i, small).unwrap();
        let (c_large, _) = lmsr::buy(&q, b, i, large).unwrap();
        assert!(c_large >= c_small);

        let mut up = q;
        up[i] += small as i64;
        assert!(lmsr::cost(&up, b).unwrap() >= lmsr::cost(&q, b).unwrap());
        assert!(lmsr::prices(&up, b).unwrap()[i] >= lmsr::prices(&q, b).unwrap()[i]);
    }
}

#[test]
fn rejects_out_of_range_inputs() {
    assert!(lmsr::cost(&[0; 3], B_MIN - 1).is_err());
    assert!(lmsr::cost(&[0; 3], B_MAX + 1).is_err());
    assert!(lmsr::cost(&[Q_MAX + 1, 0, 0], B_MIN).is_err());
    assert!(lmsr::buy(&[Q_MAX, 0, 0], B_MIN, 0, 1).is_err());
    assert!(lmsr::sell(&[-Q_MAX, 0, 0], B_MIN, 0, 1).is_err());
    assert!(lmsr::buy(&[0; 3], B_MIN, 0, u64::MAX).is_err());
}

/// The pure model of a market: random trades never leave the vault short of
/// the largest supply, and buying then selling never profits.
#[test]
fn random_trading_keeps_vault_above_max_supply() {
    let mut rng = Rng(7);
    for _ in 0..200 {
        let b = rng.b();
        let mut q = [0i64; 3];
        // supplyᵢ = qᵢ + sets. `sets` goes negative when a holder merges
        // tokens that the LMSR issued, so it is signed.
        let mut sets: i64 = 0;
        let mut vault = lmsr::subsidy(b).unwrap();
        for _ in 0..500 {
            let i = rng.range(0, 2) as usize;
            let amount = rng.log(36);
            match rng.range(0, 3) {
                0 => {
                    let (paid, next) = lmsr::buy(&q, b, i, amount).unwrap();
                    let (back, _) = lmsr::sell(&next, b, i, amount).unwrap();
                    assert!(back <= paid, "round trip profits");
                    vault += paid;
                    q = next;
                }
                1 => {
                    if q[i] + sets < amount as i64 {
                        continue;
                    }
                    let (got, next) = lmsr::sell(&q, b, i, amount).unwrap();
                    vault -= got;
                    q = next;
                }
                2 => {
                    vault += amount;
                    sets += amount as i64;
                }
                _ => {
                    if q.iter().min().unwrap() + sets < amount as i64 {
                        continue;
                    }
                    vault -= amount;
                    sets -= amount as i64;
                }
            }
            let max_supply = q.iter().max().unwrap() + sets;
            assert!(vault as i64 >= max_supply, "vault {vault} < max supply {max_supply}");
            let sum: u128 = lmsr::prices(&q, b).unwrap().iter().sum();
            assert!(ONE - sum < ONE / 1_000_000, "prices sum below 1 - 1e-6");
        }
    }
}
