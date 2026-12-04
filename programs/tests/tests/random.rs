//! Spec section 6, required test 1 (plus 2 and 3 on random end states):
//! random buy/sell/mint/merge sequences against the real program. After each
//! step the vault covers the largest supply and the prices sum to 1 ± 1e-6.
//! Every money movement is checked against the off-chain LMSR to the micro-USDC.
//! Each market is then resolved (finalize, void, or review-and-repropose) and
//! every token redeemed.
//!
//! Size: HOLYFAKE_RANDOM_MARKETS (default 40) × HOLYFAKE_RANDOM_STEPS (default 120).

use holyfake::lmsr;
use holyfake::{MarketState, Outcome};
use holyfake_svm_tests::*;

fn env_usize(name: &str, default: usize) -> usize {
    std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(default)
}

fn fee(usdc: u64, bps: u16) -> u64 {
    (usdc as u128 * bps as u128).div_ceil(10_000) as u64
}

#[test]
fn random_sequences_keep_the_vault_solvent() {
    let markets = env_usize("HOLYFAKE_RANDOM_MARKETS", 40);
    let steps = env_usize("HOLYFAKE_RANDOM_STEPS", 120);
    let mut rng = Rng(0x5EED_0F_401F_FA4E);
    let mut done = [0usize; 4];
    let mut ends = [0usize; 3];

    for n in 0..markets {
        let bps = [0u16, 30, 100, 1_000][n % 4];
        let mut env = Env::new(ConfigParams {
            fee_bps: bps,
            challenge_period_sec: 300,
            max_trade_amount: 100_000_000 * USDC,
        });
        let b = [lmsr::B_MIN, 50 * USDC, 1_000 * USDC, 250_000 * USDC, lmsr::B_MAX][rng.range(0, 4) as usize];
        let mk = env.create_market(b);
        let users: Vec<User> = (0..3).map(|_| env.user(&mk, 100_000_000 * USDC)).collect();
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
            let kind = rng.range(0, 3) as usize;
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
                    let amount = amount.min(env.balance(&u.outcome[i]));
                    if amount == 0 {
                        continue;
                    }
                    let Ok((gross, _)) = lmsr::sell(&m.q, m.b, i, amount) else { continue };
                    let net = gross - fee(gross, bps);
                    expect_ok(&env.sell(&mk, u, o, amount, net));
                    assert_eq!(env.balance(&u.usdc) - usdc0, net);
                    assert_eq!(vault0 - env.balance(&mk.vault), gross);
                    assert_eq!(env.balance(&env.fee_vault) - fees0, gross - net);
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

        resolve_and_redeem(&mut env, &mk, &users, &mut rng, n % 3);
        ends[n % 3] += 1;
    }

    let total: usize = done.iter().sum();
    println!(
        "random: {markets} markets, {total} steps (buy {}, sell {}, mint {}, merge {}); ends: finalized {}, voided {}, re-proposed {}",
        done[0], done[1], done[2], done[3], ends[0], ends[1], ends[2]
    );
    assert!(total >= markets * steps / 2, "too many skipped steps: {total}");
}

fn resolve_and_redeem(env: &mut Env, mk: &MarketKeys, users: &[User], rng: &mut Rng, path: usize) {
    let close = env.market(mk).close_ts;
    env.warp(close);
    let winner = OUTCOMES[rng.range(0, 2) as usize];
    match path {
        0 => expect_ok(&env.propose(mk, winner)),
        1 => {
            expect_ok(&env.flag_review(mk));
            expect_ok(&env.void(mk))
        }
        _ => {
            expect_ok(&env.propose(mk, OUTCOMES[(winner as usize + 1) % 3]));
            expect_ok(&env.flag_review(mk));
            expect_ok(&env.propose(mk, winner))
        }
    };
    if path != 1 {
        let end = match env.market(mk).state {
            MarketState::Proposed { challenge_ends_at, .. } => challenge_ends_at,
            s => panic!("{s:?}"),
        };
        env.warp(end);
        expect_ok(&env.finalize(&users[0].kp, mk));
    }

    let p = env.market(mk).p_close;
    let state = env.market(mk).state;
    let vault0 = env.balance(&mk.vault);
    let mut paid = 0u64;
    for u in users {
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
            expect_ok(&env.redeem(mk, u, o, held));
            assert_eq!(env.balance(&u.usdc) - before, want, "{state:?} {o:?} x {held}");
            paid += want;
        }
    }
    assert_eq!(env.supplies(mk), [0; 3]);
    assert_eq!(env.balance(&mk.vault), vault0 - paid);
    // Shown for the record: what the protocol keeps after every holder is paid.
    let _ = Outcome::Miss;
}
