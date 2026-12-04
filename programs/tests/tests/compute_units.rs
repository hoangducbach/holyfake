//! Spec section 6, required test 6: compute units of user_buy and user_sell,
//! at a fresh market and at large q, under both token programs a cluster may
//! run (p-token and classic SPL Token 3.5.0). Prints one line per measurement;
//! the numbers go into docs/measurements/compute-units-<date>.md.
//!
//! Each transaction carries only the program instruction (no compute budget
//! instruction), so it runs under the default 200,000 CU limit.

use anchor_spl::token::spl_token;
use holyfake::lmsr;
use holyfake::Outcome;
use holyfake_svm_tests::*;

const LIMIT: u64 = 200_000;

fn token_program_name(env: &Env) -> &'static str {
    let owner = env.svm.get_account(&spl_token::ID).unwrap().owner;
    if owner == anchor_lang::solana_program::bpf_loader_upgradeable::ID {
        "p-token"
    } else {
        "SPL Token 3.5.0"
    }
}

fn setup(b: u64, classic: bool) -> (Env, MarketKeys, User) {
    let params = ConfigParams { fee_bps: 100, challenge_period_sec: 300, max_trade_amount: u64::MAX / 4, ..Default::default() };
    let mut env = Env::new_with(params, classic);
    let mk = env.create_market(b);
    let u = env.user(&mk, u64::MAX / 4);
    (env, mk, u)
}

/// Measures a buy and then a sell of the same amount from the current state.
fn measure(env: &mut Env, mk: &MarketKeys, u: &User, o: Outcome, amount: u64, label: &str) -> (u64, u64) {
    let q = env.market(mk).q;
    let buy = expect_ok(&env.buy(mk, u, o, amount, u64::MAX));
    let m = env.market(mk);
    let (gross, _) = lmsr::sell(&m.q, m.b, o as usize, amount).unwrap();
    if gross - (gross as u128 * 100).div_ceil(10_000) as u64 == 0 {
        // Worth 0 after rounding: the program refuses such a sell (SEC-7).
        expect_custom(&env.sell(mk, u, o, amount, 0), code(HolyfakeError::ZeroAmount));
        println!(
            "CU | {} | {label} | b={} | q={q:?} | {o:?} x {amount} | buy {buy} | sell refused: worth 0",
            token_program_name(env),
            m.b
        );
        return (buy, 0);
    }
    let sell = expect_ok(&env.sell(mk, u, o, amount, 0));
    println!(
        "CU | {} | {label} | b={} | q={q:?} | {o:?} x {amount} | buy {buy} | sell {sell}",
        token_program_name(env),
        env.market(mk).b
    );
    (buy, sell)
}

fn run(classic: bool) -> (u64, u64) {
    let mut worst = (0u64, 0u64);
    let mut keep = |x: (u64, u64)| worst = (worst.0.max(x.0), worst.1.max(x.1));

    for b in [1_000 * USDC, lmsr::B_MAX] {
        let (mut env, mk, u) = setup(b, classic);
        // No LMSR math at all: the fixed cost of accounts, CPIs and the solvency check.
        let mint = expect_ok(&env.mint_set(&mk, &u, USDC));
        let merge = expect_ok(&env.merge_set(&mk, &u, USDC));
        println!("CU | {} | no math | b={b} | mint_set {mint} | merge_set {merge}", token_program_name(&env));
        keep(measure(&mut env, &mk, &u, Outcome::Miss, USDC, "fresh, small trade"));
        keep(measure(&mut env, &mk, &u, Outcome::Hold, 5 * b, "fresh, trade of 5b"));

        // Large q, all three exponentials non-trivial: q = (30b, 28b, 25b).
        for (o, k) in [(Outcome::Miss, 30), (Outcome::Hold, 28), (Outcome::Fake, 25)] {
            expect_ok(&env.buy(&mk, &u, o, k * b, u64::MAX));
        }
        keep(measure(&mut env, &mk, &u, Outcome::Fake, USDC, "large q, gaps < 45b"));
        keep(measure(&mut env, &mk, &u, Outcome::Miss, b, "large q, gaps < 45b"));

        // Very large q: one outcome 2^50 ahead (exp of the others underflows to 0).
        expect_ok(&env.buy(&mk, &u, Outcome::Miss, 1 << 50, u64::MAX));
        keep(measure(&mut env, &mk, &u, Outcome::Hold, USDC, "q_miss ~ 2^50"));
        keep(measure(&mut env, &mk, &u, Outcome::Miss, USDC, "q_miss ~ 2^50"));
    }

    // Random sweep over states with every gap below 45b, where exp and ln do the most work.
    let b = 10_000 * USDC;
    let (mut env, mk, u) = setup(b, classic);
    let mut rng = Rng(42);
    let mut sweep = (0u64, 0u64);
    for _ in 0..60 {
        let o = OUTCOMES[rng.range(0, 2) as usize];
        let amount = rng.range(1, 8 * b);
        let buy = expect_ok(&env.buy(&mk, &u, o, amount, u64::MAX));
        let sell = expect_ok(&env.sell(&mk, &u, o, rng.range(1, amount), 0));
        sweep = (sweep.0.max(buy), sweep.1.max(sell));
    }
    println!(
        "CU | {} | random sweep, 60 buys and 60 sells, b=10000 USDC | max buy {} | max sell {}",
        token_program_name(&env),
        sweep.0,
        sweep.1
    );
    keep(sweep);
    println!("CU | {} | worst | buy {} | sell {} | limit {LIMIT}", token_program_name(&env), worst.0, worst.1);
    worst
}

#[test]
fn buy_and_sell_compute_units_p_token() {
    let worst = run(false);
    assert!(worst.0 < LIMIT && worst.1 < LIMIT);
}

#[test]
fn buy_and_sell_compute_units_classic_spl_token() {
    let worst = run(true);
    assert!(worst.0 < LIMIT && worst.1 < LIMIT);
}
