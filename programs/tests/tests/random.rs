//! Spec section 6, required test 1 (plus 2 and 3 on random end states):
//! random buy/sell/mint/merge sequences against the real program. After each
//! step the vault covers the largest supply and the prices sum to 1 ± 1e-6.
//! Every money movement is checked against the off-chain LMSR to the micro-USDC.
//!
//! Each market opens a random time after creation (no trade before open_ts),
//! then ends on one of six paths: finalize; flag and admin void; propose, flag,
//! re-propose, override, finalize; anyone voids after the resolve timeout;
//! admin voids a proposal; anyone voids after the review timeout. Some holders
//! redeem, the admin sweeps the surplus (the vault must then hold exactly the
//! liability), the rest redeem in full, and the fees are withdrawn.
//!
//! Size: HOLYFAKE_RANDOM_MARKETS (default 48) × HOLYFAKE_RANDOM_STEPS (default 120).

use holyfake::lmsr;
use holyfake::{MarketState, Outcome};
use holyfake_svm_tests::*;
use solana_keypair::Keypair;
use solana_signer::Signer;

const PATHS: usize = 6;

fn env_usize(name: &str, default: usize) -> usize {
    std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(default)
}

fn fee(usdc: u64, bps: u16) -> u64 {
    (usdc as u128 * bps as u128).div_ceil(10_000) as u64
}

#[test]
fn random_sequences_keep_the_vault_solvent() {
    let markets = env_usize("HOLYFAKE_RANDOM_MARKETS", 48);
    let steps = env_usize("HOLYFAKE_RANDOM_STEPS", 120);
    let mut rng = Rng(0x5EED_0F_401F_FA4E);
    let mut done = [0usize; 5];
    let mut ends = [0usize; PATHS];
    let mut swept = 0u64;

    for n in 0..markets {
        let bps = [0u16, 30, 100, 1_000][n % 4];
        let mut env = Env::new(ConfigParams {
            fee_bps: bps,
            challenge_period_sec: 300,
            max_trade_amount: 100_000_000 * USDC,
            ..Default::default()
        });
        let b = [lmsr::B_MIN, 50 * USDC, 1_000 * USDC, 250_000 * USDC, lmsr::B_MAX][rng.range(0, 4) as usize];
        let resolver = env.resolver.insecure_clone();
        let mut args = env.default_market_args(b);
        args.open_ts = env.now() + rng.range(0, 900) as i64;
        let (ix, mk) = env.create_market_ix(&resolver.pubkey(), &args);
        expect_ok(&env.send(ix, &[&resolver]));
        let users: Vec<User> = (0..3).map(|_| env.user(&mk, 100_000_000 * USDC)).collect();
        if args.open_ts > env.now() {
            expect_custom(&env.buy(&mk, &users[0], Outcome::Miss, USDC, u64::MAX), code(HolyfakeError::TradingNotOpen));
            env.warp(args.open_ts);
        }
        // Trade sizes up to about 8b, so prices move across the whole range.
        let bits = (64 - b.leading_zeros() + 3).min(46);

        for _ in 0..steps {
            let u = &users[rng.range(0, 2) as usize];
            let o = OUTCOMES[rng.range(0, 2) as usize];
            let i = o as usize;
            let amount = rng.log(bits);
            let m = env.market(&mk);
            let usdc0 = env.balance(&u.usdc);
            let vault0 = env.balance(&mk.vault);
            let fees0 = env.balance(&env.fee_vault);
            let mut kind = rng.range(0, 3) as usize;
            match kind {
                0 => {
                    let Ok((cost, _)) = lmsr::buy(&m.q, m.b, i, amount) else { continue };
                    let total = cost + fee(cost, bps);
                    if total > usdc0 {
                        continue;
                    }
                    expect_ok(&env.buy(&mk, u, o, amount, total));
                    assert_eq!(usdc0 - env.balance(&u.usdc), total);
                    assert_eq!(env.balance(&mk.vault) - vault0, cost);
                    assert_eq!(env.balance(&env.fee_vault) - fees0, total - cost);
                }
                1 => {
                    let held = env.balance(&u.outcome[i]);
                    let amount = amount.min(held);
                    if amount == 0 {
                        continue;
                    }
                    let Ok((gross, _)) = lmsr::sell(&m.q, m.b, i, amount) else { continue };
                    let net = gross - fee(gross, bps);
                    if net == 0 {
                        // SEC-7: a sell worth nothing is refused and burns nothing.
                        expect_custom(&env.sell(&mk, u, o, amount, 0), code(HolyfakeError::ZeroAmount));
                        assert_eq!(env.balance(&u.outcome[i]), held);
                        kind = 4;
                    } else {
                        expect_ok(&env.sell(&mk, u, o, amount, net));
                        assert_eq!(env.balance(&u.usdc) - usdc0, net);
                        assert_eq!(vault0 - env.balance(&mk.vault), gross);
                        assert_eq!(env.balance(&env.fee_vault) - fees0, gross - net);
                    }
                }
                2 => {
                    let amount = amount.min(usdc0);
                    expect_ok(&env.mint_set(&mk, u, amount));
                    assert_eq!(env.balance(&mk.vault) - vault0, amount);
                }
                _ => {
                    let held = u.outcome.map(|a| env.balance(&a));
                    let amount = amount.min(*held.iter().min().unwrap());
                    if amount == 0 {
                        continue;
                    }
                    expect_ok(&env.merge_set(&mk, u, amount));
                    assert_eq!(vault0 - env.balance(&mk.vault), amount);
                }
            }
            done[kind] += 1;
            env.assert_vault_covers_max_supply(&mk);
            env.assert_prices_sum_to_one(&mk);
        }

        let path = n % PATHS;
        resolve(&mut env, &mk, &mut rng, path);
        swept += redeem_sweep_redeem(&mut env, &mk, &users, &mut rng);
        ends[path] += 1;

        let fees = env.balance(&env.fee_vault);
        let treasury = env.balance(&env.treasury);
        let admin = env.admin.insecure_clone();
        expect_ok(&env.withdraw_fees_as(&admin));
        assert_eq!(env.balance(&env.treasury) - treasury, fees);
        assert_eq!(env.balance(&env.fee_vault), 0);
    }

    let total: usize = done.iter().sum();
    println!(
        "random: {markets} markets, {total} steps (buy {}, sell {}, refused zero sell {}, mint {}, merge {}); \
         ends: finalized {}, flag+admin void {}, re-proposed+override {}, timeout void from open {}, \
         admin void of proposal {}, timeout void from review {}; swept {swept} micro-USDC",
        done[0], done[1], done[4], done[2], done[3], ends[0], ends[1], ends[2], ends[3], ends[4], ends[5]
    );
    assert!(total >= markets * steps / 2, "too many skipped steps: {total}");
}

fn challenge_end(env: &Env, mk: &MarketKeys) -> i64 {
    match env.market(mk).state {
        MarketState::Proposed { challenge_ends_at, .. } => challenge_ends_at,
        s => panic!("{s:?}"),
    }
}

fn resolve(env: &mut Env, mk: &MarketKeys, rng: &mut Rng, path: usize) {
    let close = env.market(mk).close_ts;
    let q = env.market(mk).q;
    env.warp(close);
    let winner = OUTCOMES[rng.range(0, 2) as usize];
    let other = OUTCOMES[(winner as usize + 1) % 3];
    let anyone = Keypair::new();
    env.svm.airdrop(&anyone.pubkey(), 1_000_000_000).unwrap();
    let admin = env.admin.insecure_clone();
    match path {
        0 => {
            expect_ok(&env.propose(mk, winner));
        }
        1 => {
            expect_ok(&env.flag_review(mk));
            expect_ok(&env.void(mk));
        }
        2 => {
            expect_ok(&env.propose(mk, other));
            expect_ok(&env.flag_review(mk));
            expect_ok(&env.propose(mk, other));
            env.warp(close + 100);
            expect_ok(&env.override_as(&admin, mk, winner));
            assert_eq!(challenge_end(env, mk), close + 100 + 300);
        }
        3 => {
            env.warp(close + RESOLVE_TIMEOUT - 1);
            expect_custom(&env.public_void(&anyone, mk), code(HolyfakeError::TimeoutNotReached));
            env.warp(close + RESOLVE_TIMEOUT);
            expect_ok(&env.public_void(&anyone, mk));
        }
        4 => {
            expect_ok(&env.propose(mk, winner));
            expect_ok(&env.void(mk));
        }
        _ => {
            expect_ok(&env.flag_review(mk));
            env.warp(close + REVIEW_TIMEOUT);
            expect_ok(&env.public_void(&anyone, mk));
        }
    }
    if let MarketState::Proposed { .. } = env.market(mk).state {
        let end = challenge_end(env, mk);
        env.warp(end - 1);
        expect_custom(&env.finalize(&anyone, mk), code(HolyfakeError::ChallengePeriodActive));
        env.warp(end);
        expect_custom(&env.flag_review(mk), code(HolyfakeError::ChallengePeriodOver));
        expect_ok(&env.finalize(&anyone, mk));
    }
    let m = env.market(mk);
    assert!(matches!(m.state, MarketState::Finalized { .. } | MarketState::Voided));
    assert_eq!(m.p_close, lmsr::prices(&q, m.b).unwrap(), "p_close is the price at close");
}

/// Redeems every holding of one user per pass, sweeping after the first pass.
/// Returns the amount swept.
fn redeem_sweep_redeem(env: &mut Env, mk: &MarketKeys, users: &[User], rng: &mut Rng) -> u64 {
    let state = env.market(mk).state;
    let p = env.market(mk).p_close;
    let admin = env.admin.insecure_clone();
    let first = rng.range(0, users.len() as u64 - 1) as usize;
    let order: Vec<usize> = (0..users.len()).map(|k| (first + k) % users.len()).collect();
    let mut swept = 0;
    for (pass, &k) in order.iter().enumerate() {
        let u = &users[k];
        for o in OUTCOMES {
            let held = env.balance(&u.outcome[o as usize]);
            if held == 0 {
                continue;
            }
            let want = match state {
                MarketState::Voided => ((held as u128 * p[o as usize]) >> 64) as u64,
                MarketState::Finalized { outcome } if outcome == o => held,
                _ => 0,
            };
            let before = env.balance(&u.usdc);
            if matches!(state, MarketState::Voided) && want == 0 {
                expect_custom(&env.redeem(mk, u, o, held), code(HolyfakeError::ZeroAmount));
                continue;
            }
            expect_ok(&env.redeem(mk, u, o, held));
            assert_eq!(env.balance(&u.usdc) - before, want, "{state:?} {o:?} x {held}");
            assert!(env.balance(&mk.vault) >= env.liability(mk));
        }
        if pass == 0 {
            let vault = env.balance(&mk.vault);
            let liability = env.liability(mk);
            expect_ok(&env.sweep_as(&admin, mk));
            assert_eq!(env.balance(&mk.vault), liability, "sweep leaves exactly the liability");
            swept += vault - liability;
        }
    }
    // Whatever is left over now (rounding, dust nobody can redeem) can go too.
    let liability = env.liability(mk);
    let vault = env.balance(&mk.vault);
    expect_ok(&env.sweep_as(&admin, mk));
    assert_eq!(env.balance(&mk.vault), liability);
    swept + vault - liability
}
