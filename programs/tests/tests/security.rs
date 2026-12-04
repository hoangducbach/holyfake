//! Fixes from the security review of commit 1f4c9cd (SEC-2, 3, 5, 7, 8).
//! Each test was written first and seen failing on its assertion.

use holyfake::lmsr;
use holyfake::{MarketState, Outcome};
use holyfake_svm_tests::*;
use solana_keypair::Keypair;
use solana_signer::Signer;
use HolyfakeError::*;

const B: u64 = 1_000 * USDC;

fn funded(env: &mut Env) -> Keypair {
    let k = Keypair::new();
    env.svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    k
}

/// A market with a trader on each outcome and a set holder; returns the users.
fn traded(env: &mut Env, mk: &MarketKeys) -> Vec<User> {
    let users: Vec<User> = (0..4).map(|_| env.user(mk, 10_000 * USDC)).collect();
    for (i, o) in OUTCOMES.iter().enumerate() {
        expect_ok(&env.buy(mk, &users[i], *o, (100 + 50 * i as u64) * USDC, u64::MAX));
    }
    expect_ok(&env.mint_set(mk, &users[3], 40 * USDC));
    users
}

fn challenge_end(env: &Env, mk: &MarketKeys) -> i64 {
    match env.market(mk).state {
        MarketState::Proposed { challenge_ends_at, .. } => challenge_ends_at,
        s => panic!("not proposed: {s:?}"),
    }
}

/// Every holder redeems everything; each payout must be floor(held · p_close).
fn redeem_all_voided(env: &mut Env, mk: &MarketKeys, users: &[User]) {
    let p = env.market(mk).p_close;
    for u in users {
        for o in OUTCOMES {
            let held = env.balance(&u.outcome[o as usize]);
            let want = ((held as u128 * p[o as usize]) >> 64) as u64;
            if want == 0 {
                continue;
            }
            let before = env.balance(&u.usdc);
            expect_ok(&env.redeem(mk, u, o, held));
            assert_eq!(env.balance(&u.usdc) - before, want);
        }
    }
}

// ---- SEC-5: no trading before open_ts; bounded open_ts and duration ----

#[test]
fn sec5_buy_before_open_ts_fails_and_at_open_ts_succeeds() {
    let mut env = Env::new(ConfigParams::default());
    let resolver = env.resolver.insecure_clone();
    let mut args = env.default_market_args(B);
    args.open_ts = env.now() + 60;
    let (ix, mk) = env.create_market_ix(&resolver.pubkey(), &args);
    expect_ok(&env.send(ix, &[&resolver]));
    let u = env.user(&mk, 1_000 * USDC);

    env.warp(args.open_ts - 1);
    expect_custom(&env.buy(&mk, &u, Outcome::Hold, USDC, u64::MAX), code(TradingNotOpen));
    expect_custom(&env.mint_set(&mk, &u, USDC), code(TradingNotOpen));
    env.warp(args.open_ts);
    expect_ok(&env.buy(&mk, &u, Outcome::Hold, USDC, u64::MAX));
    expect_ok(&env.mint_set(&mk, &u, USDC));
}

#[test]
fn sec5_create_rejects_far_open_ts_and_long_duration() {
    let mut env = Env::new(ConfigParams::default());
    let resolver = env.resolver.insecure_clone();
    let try_create = |env: &mut Env, open_delay: i64, duration: u32| {
        let mut args = env.default_market_args(B);
        args.open_ts = env.now() + open_delay;
        args.duration_sec = duration;
        let (ix, _) = env.create_market_ix(&resolver.pubkey(), &args);
        env.send(ix, &[&resolver])
    };
    expect_custom(&try_create(&mut env, 15 * 60 + 1, 3_600), code(InvalidMarketParams));
    expect_custom(&try_create(&mut env, 0, 24 * 3_600 + 1), code(InvalidMarketParams));
    expect_ok(&try_create(&mut env, 15 * 60, 3_600));
    expect_ok(&try_create(&mut env, 0, 24 * 3_600));
}

// ---- SEC-8 (cheap part): non-zero k_bps and duration, k > p0 ----

#[test]
fn sec8_create_rejects_zero_k_bps_and_zero_duration() {
    let mut env = Env::new(ConfigParams::default());
    let resolver = env.resolver.insecure_clone();
    for edit in [
        |a: &mut holyfake::CreateMarketArgs| a.k_bps = 0,
        |a: &mut holyfake::CreateMarketArgs| a.duration_sec = 0,
        |a: &mut holyfake::CreateMarketArgs| a.k = a.p0,
    ] {
        let mut args = env.default_market_args(B);
        edit(&mut args);
        let (ix, _) = env.create_market_ix(&resolver.pubkey(), &args);
        expect_custom(&env.send(ix, &[&resolver]), code(InvalidMarketParams));
    }
}

// ---- SEC-7: no zero-value burns ----

#[test]
fn sec7_selling_one_base_unit_fails_and_burns_nothing() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let u = env.user(&mk, 1_000 * USDC);
    expect_ok(&env.buy(&mk, &u, Outcome::Miss, 10 * USDC, u64::MAX));
    let held = env.balance(&u.outcome[0]);
    let supply = env.supplies(&mk);
    expect_custom(&env.sell(&mk, &u, Outcome::Miss, 1, 0), code(ZeroAmount));
    assert_eq!(env.balance(&u.outcome[0]), held);
    assert_eq!(env.supplies(&mk), supply);
}

#[test]
fn sec7_voided_redeem_that_pays_zero_fails() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let u = env.user(&mk, 1_000 * USDC);
    expect_ok(&env.mint_set(&mk, &u, 1)); // 1 base unit of each, worth floor(p) = 0
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.flag_review(&mk));
    expect_ok(&env.void(&mk));
    expect_custom(&env.redeem(&mk, &u, Outcome::Miss, 1), code(ZeroAmount));
    assert_eq!(env.balance(&u.outcome[0]), 1);
}

// ---- SEC-2: liveness ----

#[test]
fn sec2a_flag_after_the_challenge_period_fails() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Hold));
    let end = challenge_end(&env, &mk);
    env.warp(end);
    expect_custom(&env.flag_review(&mk), code(ChallengePeriodOver));
    let stranger = funded(&mut env);
    expect_ok(&env.finalize(&stranger, &mk));
}

#[test]
fn sec2b_stranger_voids_an_unresolved_market_after_the_resolve_timeout() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let users = traded(&mut env, &mk);
    let stranger = funded(&mut env);
    let close = env.market(&mk).close_ts;
    let q = env.market(&mk).q;

    env.warp(close + RESOLVE_TIMEOUT - 1);
    expect_custom(&env.public_void(&stranger, &mk), code(TimeoutNotReached));
    env.warp(close + RESOLVE_TIMEOUT);
    expect_ok(&env.public_void(&stranger, &mk));
    let m = env.market(&mk);
    assert_eq!(m.state, MarketState::Voided);
    assert_eq!(m.p_close, lmsr::prices(&q, m.b).unwrap(), "p_close frozen from the closing q");
    redeem_all_voided(&mut env, &mk, &users);
}

#[test]
fn sec2b_stranger_voids_a_market_stuck_in_review() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let users = traded(&mut env, &mk);
    let stranger = funded(&mut env);
    let close = env.market(&mk).close_ts;
    env.warp(close + 50);
    // Open and before any timeout: not voidable by anyone but through review.
    expect_custom(&env.public_void(&stranger, &mk), code(TimeoutNotReached));
    expect_ok(&env.flag_review(&mk));
    assert_eq!(env.market(&mk).review_started_at, close + 50);

    env.warp(close + 50 + REVIEW_TIMEOUT - 1);
    expect_custom(&env.public_void(&stranger, &mk), code(TimeoutNotReached));
    env.warp(close + 50 + REVIEW_TIMEOUT);
    expect_ok(&env.public_void(&stranger, &mk));
    assert_eq!(env.market(&mk).state, MarketState::Voided);
    redeem_all_voided(&mut env, &mk, &users);
}

#[test]
fn sec2b_public_void_cannot_touch_proposed_or_finalized_markets() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let stranger = funded(&mut env);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Miss));
    env.warp(close + RESOLVE_TIMEOUT + REVIEW_TIMEOUT);
    expect_custom(&env.public_void(&stranger, &mk), code(InvalidTransition));
    expect_ok(&env.finalize(&stranger, &mk));
    expect_custom(&env.public_void(&stranger, &mk), code(InvalidTransition));
}

#[test]
fn sec2b_timeouts_are_bounded_at_init() {
    let mut env = Env::bare();
    let admin = env.admin.insecure_clone();
    for (resolve, review) in [(0, REVIEW_TIMEOUT), (RESOLVE_TIMEOUT, 0), (31 * 86_400, REVIEW_TIMEOUT), (RESOLVE_TIMEOUT, 31 * 86_400)] {
        let p = ConfigParams { resolve_timeout_sec: resolve, review_timeout_sec: review, ..Default::default() };
        expect_custom(&env.init_config(&admin, p), code(InvalidConfig));
    }
    expect_ok(&env.init_config(&admin, ConfigParams::default()));
    let c = env.config_account();
    assert_eq!((c.resolve_timeout_sec, c.review_timeout_sec), (RESOLVE_TIMEOUT, REVIEW_TIMEOUT));
}

#[test]
fn sec2c_admin_voids_a_proposed_market_during_the_challenge_period() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let users = traded(&mut env, &mk);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Hold));
    let resolver = env.resolver.insecure_clone();
    expect_custom(&env.void_as(&resolver, &mk), code(NotAdmin));
    expect_ok(&env.void(&mk));
    assert_eq!(env.market(&mk).state, MarketState::Voided);
    redeem_all_voided(&mut env, &mk, &users);
}

#[test]
fn sec2c_admin_cannot_void_a_proposed_market_after_the_challenge_period() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Hold));
    let end = challenge_end(&env, &mk);
    env.warp(end);
    expect_custom(&env.void(&mk), code(ChallengePeriodOver));
}

#[test]
fn sec2c_admin_override_restarts_the_challenge_period() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Hold));
    env.warp(close + 200);
    let admin = env.admin.insecure_clone();
    expect_ok(&env.override_as(&admin, &mk, Outcome::Fake));
    assert_eq!(challenge_end(&env, &mk), close + 200 + 300);
    let stranger = funded(&mut env);
    env.warp(close + 300);
    expect_custom(&env.finalize(&stranger, &mk), code(ChallengePeriodActive));
    env.warp(close + 500);
    expect_ok(&env.finalize(&stranger, &mk));
    assert_eq!(env.market(&mk).state, MarketState::Finalized { outcome: Outcome::Fake });
}

// ---- SEC-3: protocol funds can leave, and only the surplus ----

#[test]
fn sec3_admin_withdraws_fees_to_the_treasury() {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    traded(&mut env, &mk);
    let fees = env.balance(&env.fee_vault);
    assert!(fees > 0);
    let stranger = funded(&mut env);
    expect_custom(&env.withdraw_fees_as(&stranger), code(NotAdmin));
    let resolver = env.resolver.insecure_clone();
    expect_custom(&env.withdraw_fees_as(&resolver), code(NotAdmin));

    let treasury = env.balance(&env.treasury);
    let admin = env.admin.insecure_clone();
    expect_ok(&env.withdraw_fees_as(&admin));
    assert_eq!(env.balance(&env.treasury) - treasury, fees);
    assert_eq!(env.balance(&env.fee_vault), 0);
    expect_ok(&env.withdraw_fees_as(&admin));
    assert_eq!(env.balance(&env.treasury) - treasury, fees, "second withdrawal moves 0");
}

/// Finalize or void, let one holder redeem, sweep, then everyone else redeems in full.
fn sweep_scenario(void: bool) {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    let users = traded(&mut env, &mk);
    let admin = env.admin.insecure_clone();
    let stranger = funded(&mut env);
    expect_custom(&env.sweep_as(&admin, &mk), code(InvalidTransition));

    let close = env.market(&mk).close_ts;
    env.warp(close);
    if void {
        expect_ok(&env.flag_review(&mk));
        expect_ok(&env.void(&mk));
    } else {
        expect_ok(&env.propose(&mk, Outcome::Fake));
        let end = challenge_end(&env, &mk);
        env.warp(end);
        expect_ok(&env.finalize(&stranger, &mk));
    }
    // Partial redemption first: the FAKE holder redeems half.
    let half = env.balance(&users[2].outcome[2]) / 2;
    expect_ok(&env.redeem(&mk, &users[2], Outcome::Fake, half));

    expect_custom(&env.sweep_as(&stranger, &mk), code(NotAdmin));
    let liability = env.liability(&mk);
    let vault = env.balance(&mk.vault);
    assert!(vault > liability);
    let treasury = env.balance(&env.treasury);
    expect_ok(&env.sweep_as(&admin, &mk));
    assert_eq!(env.balance(&mk.vault), liability, "sweep leaves exactly the liability");
    assert_eq!(env.balance(&env.treasury) - treasury, vault - liability);
    expect_ok(&env.sweep_as(&admin, &mk));
    assert_eq!(env.balance(&mk.vault), liability, "second sweep moves 0");

    if void {
        redeem_all_voided(&mut env, &mk, &users);
    } else {
        for u in &users {
            let held = env.balance(&u.outcome[2]);
            if held > 0 {
                let before = env.balance(&u.usdc);
                expect_ok(&env.redeem(&mk, u, Outcome::Fake, held));
                assert_eq!(env.balance(&u.usdc) - before, held);
            }
        }
        assert_eq!(env.balance(&mk.vault), 0, "every winning token paid from exactly the liability");
    }
}

#[test]
fn sec3_sweep_of_a_finalized_market_leaves_exactly_the_winning_supply() {
    sweep_scenario(false);
}

#[test]
fn sec3_sweep_of_a_voided_market_leaves_exactly_the_floor_liability() {
    sweep_scenario(true);
}
