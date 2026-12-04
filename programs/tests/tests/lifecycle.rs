//! Spec section 6, required tests 2, 3 and 4: settle scenarios, void, authorization.

use anchor_lang::error::ErrorCode as AnchorError;
use anchor_lang::prelude::Pubkey;
use holyfake::lmsr;
use holyfake::{MarketState, Outcome};
use holyfake_svm_tests::*;
use solana_keypair::Keypair;
use solana_signer::Signer;
use HolyfakeError::*;

const B: u64 = 1_000 * USDC;

fn setup() -> (Env, MarketKeys) {
    let mut env = Env::new(ConfigParams::default());
    let mk = env.create_market(B);
    (env, mk)
}

fn anchor(e: AnchorError) -> u32 {
    u32::from(e)
}

/// Three traders, one on each outcome, plus one holder of minted sets.
fn trade_everything(env: &mut Env, mk: &MarketKeys) -> Vec<User> {
    let users: Vec<User> = (0..4).map(|_| env.user(mk, 10_000 * USDC)).collect();
    for (i, o) in OUTCOMES.iter().enumerate() {
        expect_ok(&env.buy(mk, &users[i], *o, (100 + 50 * i as u64) * USDC, u64::MAX));
    }
    expect_ok(&env.mint_set(mk, &users[3], 40 * USDC));
    expect_ok(&env.sell(mk, &users[3], Outcome::Miss, 15 * USDC, 0));
    expect_ok(&env.sell(mk, &users[1], Outcome::Hold, 30 * USDC, 0));
    env.assert_vault_covers_max_supply(mk);
    users
}

fn challenge_end(env: &Env, mk: &MarketKeys) -> i64 {
    match env.market(mk).state {
        MarketState::Proposed { challenge_ends_at, .. } => challenge_ends_at,
        s => panic!("not proposed: {s:?}"),
    }
}

/// Redeems every token every user holds; returns total USDC paid.
fn redeem_all(env: &mut Env, mk: &MarketKeys, users: &[User], expected: impl Fn(Outcome, u64) -> u64) -> u64 {
    let mut total = 0;
    for u in users {
        for o in OUTCOMES {
            let held = env.balance(&u.outcome[o as usize]);
            if held == 0 {
                continue;
            }
            let before = env.balance(&u.usdc);
            expect_ok(&env.redeem(mk, u, o, held));
            let paid = env.balance(&u.usdc) - before;
            assert_eq!(paid, expected(o, held), "payout for {o:?} x {held}");
            assert_eq!(env.balance(&u.outcome[o as usize]), 0);
            total += paid;
        }
    }
    total
}

#[test]
fn create_market_moves_the_subsidy_and_opens_at_one_third() {
    let (env, mk) = setup();
    assert_eq!(env.balance(&mk.vault), lmsr::subsidy(B).unwrap());
    assert_eq!(env.supplies(&mk), [0; 3]);
    let m = env.market(&mk);
    assert_eq!(m.state, MarketState::Open);
    assert_eq!(m.q, [0; 3]);
    let p = lmsr::prices(&m.q, m.b).unwrap();
    assert!(p[0] == p[1] && p[1] == p[2]);
    env.assert_prices_sum_to_one(&mk);
}

fn settle(winner: Outcome) {
    let (mut env, mk) = setup();
    let users = trade_everything(&mut env, &mk);

    expect_custom(&env.propose(&mk, winner), code(MarketNotClosed));
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, winner));
    let p_close = env.market(&mk).p_close;
    assert!(p_close.iter().sum::<u128>() <= lmsr::ONE);

    expect_custom(&env.redeem(&mk, &users[winner as usize], winner, 1), code(NotRedeemable));
    let end = challenge_end(&env, &mk);
    assert_eq!(end, close + 300);
    env.warp(end - 1);
    expect_custom(&env.finalize(&users[0].kp, &mk), code(ChallengePeriodActive));
    expect_custom(&env.redeem(&mk, &users[winner as usize], winner, 1), code(NotRedeemable));
    env.warp(end);
    expect_ok(&env.finalize(&users[0].kp, &mk));
    assert_eq!(env.market(&mk).state, MarketState::Finalized { outcome: winner });

    let vault_before = env.balance(&mk.vault);
    let winning_supply = env.supplies(&mk)[winner as usize];
    let paid = redeem_all(&mut env, &mk, &users, |o, held| if o == winner { held } else { 0 });
    assert_eq!(paid, winning_supply, "every winning token paid exactly 1 USDC");
    assert_eq!(env.supplies(&mk), [0; 3]);
    assert_eq!(env.balance(&mk.vault), vault_before - paid);
}

#[test]
fn settle_miss_pays_miss_holders_only() {
    settle(Outcome::Miss);
}

#[test]
fn settle_hold_pays_hold_holders_only() {
    settle(Outcome::Hold);
}

#[test]
fn settle_fake_pays_fake_holders_only() {
    settle(Outcome::Fake);
}

#[test]
fn admin_override_inside_the_challenge_period_changes_the_payout() {
    let (mut env, mk) = setup();
    let users = trade_everything(&mut env, &mk);
    let close = env.market(&mk).close_ts;
    env.warp(close + 10);
    expect_ok(&env.propose(&mk, Outcome::Hold));
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    expect_custom(&env.override_as(&stranger, &mk, Outcome::Fake), code(NotAdmin));
    let admin = env.admin.insecure_clone();
    expect_ok(&env.override_as(&admin, &mk, Outcome::Fake));
    let end = challenge_end(&env, &mk);
    assert_eq!(end, close + 10 + 300, "the override at close + 10 starts a fresh challenge period");
    env.warp(end);
    expect_custom(&env.override_as(&admin, &mk, Outcome::Miss), code(ChallengePeriodOver));
    expect_ok(&env.finalize(&stranger, &mk));
    redeem_all(&mut env, &mk, &users, |o, held| if o == Outcome::Fake { held } else { 0 });
}

#[test]
fn void_pays_closing_prices_without_overdrawing() {
    let (mut env, mk) = setup();
    let users = trade_everything(&mut env, &mk);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_custom(&env.void(&mk), code(InvalidTransition));
    expect_ok(&env.flag_review(&mk));
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    expect_custom(&env.void_as(&stranger, &mk), code(NotAdmin));
    expect_ok(&env.void(&mk));
    assert_eq!(env.market(&mk).state, MarketState::Voided);
    expect_custom(&env.finalize(&stranger, &mk), code(InvalidTransition));

    let p = env.market(&mk).p_close;
    let vault_before = env.balance(&mk.vault);
    let owed: u128 = env.supplies(&mk).iter().zip(p.iter()).map(|(s, p)| (*s as u128 * p) >> 64).sum();
    assert!(vault_before as u128 >= owed);
    let paid = redeem_all(&mut env, &mk, &users, |o, held| ((held as u128 * p[o as usize]) >> 64) as u64);
    assert!(paid <= vault_before);
    assert_eq!(env.supplies(&mk), [0; 3]);
    println!("void: vault {vault_before}, paid {paid}, left {}", env.balance(&mk.vault));
}

#[test]
fn review_can_return_to_proposed() {
    let (mut env, mk) = setup();
    let users = trade_everything(&mut env, &mk);
    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_ok(&env.propose(&mk, Outcome::Miss));
    expect_ok(&env.flag_review(&mk));
    expect_custom(&env.finalize(&users[0].kp, &mk), code(InvalidTransition));
    expect_ok(&env.propose(&mk, Outcome::Hold));
    let end = challenge_end(&env, &mk);
    env.warp(end);
    expect_ok(&env.finalize(&users[0].kp, &mk));
    redeem_all(&mut env, &mk, &users, |o, held| if o == Outcome::Hold { held } else { 0 });
}

#[test]
fn only_the_upgrade_authority_can_init_config_and_only_once() {
    let mut env = Env::bare();
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 10_000_000_000).unwrap();
    expect_custom(&env.init_config(&stranger, ConfigParams::default()), code(NotUpgradeAuthority));

    let admin = env.admin.insecure_clone();
    // Treasury must belong to the resolver.
    let not_resolvers = env.token_account(env.usdc_mint, stranger.pubkey(), 0);
    let resolver = env.resolver.pubkey();
    expect_custom(
        &env.init_config_with(&admin, resolver, not_resolvers, ConfigParams::default()),
        code(InvalidConfig),
    );
    expect_custom(
        &env.init_config(&admin, ConfigParams { fee_bps: 1_001, ..Default::default() }),
        code(InvalidConfig),
    );
    expect_ok(&env.init_config(&admin, ConfigParams::default()));
    assert!(env.init_config(&admin, ConfigParams::default()).is_err(), "second init must fail");
    let c = env.config_account();
    assert_eq!(c.admin, admin.pubkey());
    assert_eq!(c.resolver, resolver);
}

#[test]
fn strangers_cannot_call_resolver_or_admin_instructions() {
    let (mut env, mk) = setup();
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 10_000_000_000).unwrap();

    let args = env.default_market_args(B);
    let (ix, _) = env.create_market_ix(&stranger.pubkey(), &args);
    expect_custom(&env.send(ix, &[&stranger]), code(NotResolver));

    let close = env.market(&mk).close_ts;
    env.warp(close);
    expect_custom(&env.propose_as(&stranger, &mk, Outcome::Hold), code(NotResolver));
    expect_custom(&env.flag_review_as(&stranger, &mk), code(NotResolver));
    expect_ok(&env.propose(&mk, Outcome::Hold));
    expect_custom(&env.override_as(&stranger, &mk, Outcome::Fake), code(NotAdmin));
    // The resolver is not the admin either.
    let resolver = env.resolver.insecure_clone();
    expect_custom(&env.override_as(&resolver, &mk, Outcome::Fake), code(NotAdmin));
    expect_ok(&env.flag_review(&mk));
    expect_custom(&env.void_as(&stranger, &mk), code(NotAdmin));
    expect_custom(&env.void_as(&resolver, &mk), code(NotAdmin));
}

#[test]
fn create_market_validates_its_inputs() {
    let mut env = Env::new(ConfigParams::default());
    let resolver = env.resolver.insecure_clone();
    let mut args = env.default_market_args(B);
    args.open_ts = env.now() - 1;
    let (ix, _) = env.create_market_ix(&resolver.pubkey(), &args);
    expect_custom(&env.send(ix, &[&resolver]), code(OpenTsInPast));

    let mut args = env.default_market_args(B);
    args.k = args.p0;
    let (ix, _) = env.create_market_ix(&resolver.pubkey(), &args);
    expect_custom(&env.send(ix, &[&resolver]), code(InvalidMarketParams));

    let mut args = env.default_market_args(lmsr::B_MIN - 1);
    args.b = lmsr::B_MIN - 1;
    let (ix, _) = env.create_market_ix(&resolver.pubkey(), &args);
    expect_custom(&env.send(ix, &[&resolver]), code(InvalidMarketParams));
}

#[test]
fn no_trading_after_close_and_no_redeem_while_open() {
    let (mut env, mk) = setup();
    let u = env.user(&mk, 10_000 * USDC);
    expect_ok(&env.mint_set(&mk, &u, 10 * USDC));
    expect_custom(&env.redeem(&mk, &u, Outcome::Miss, 1), code(NotRedeemable));

    let close = env.market(&mk).close_ts;
    env.warp(close - 1);
    expect_ok(&env.buy(&mk, &u, Outcome::Hold, USDC, u64::MAX));
    env.warp(close);
    expect_custom(&env.buy(&mk, &u, Outcome::Hold, USDC, u64::MAX), code(TradingClosed));
    expect_custom(&env.sell(&mk, &u, Outcome::Hold, USDC, 0), code(TradingClosed));
    expect_custom(&env.mint_set(&mk, &u, USDC), code(TradingClosed));
    // Merge stays open until an outcome is proposed (spec), then stops.
    expect_ok(&env.merge_set(&mk, &u, USDC));
    expect_ok(&env.propose(&mk, Outcome::Miss));
    expect_custom(&env.merge_set(&mk, &u, USDC), code(MarketNotOpen));
}

#[test]
fn trade_limits_and_slippage() {
    let mut env = Env::new(ConfigParams { max_trade_amount: 500 * USDC, ..Default::default() });
    let mk = env.create_market(B);
    let u = env.user(&mk, 10_000 * USDC);
    expect_custom(&env.buy(&mk, &u, Outcome::Miss, 500 * USDC + 1, u64::MAX), code(TradeLimitExceeded));
    expect_custom(&env.buy(&mk, &u, Outcome::Miss, 0, u64::MAX), code(ZeroAmount));

    let m = env.market(&mk);
    let (cost, _) = lmsr::buy(&m.q, m.b, 0, 100 * USDC).unwrap();
    let total = cost + (cost as u128 * 100).div_ceil(10_000) as u64;
    expect_custom(&env.buy(&mk, &u, Outcome::Miss, 100 * USDC, total - 1), code(SlippageCost));
    let before = env.balance(&u.usdc);
    expect_ok(&env.buy(&mk, &u, Outcome::Miss, 100 * USDC, total));
    assert_eq!(before - env.balance(&u.usdc), total);
    assert_eq!(env.balance(&env.fee_vault), total - cost);

    let m = env.market(&mk);
    let (gross, _) = lmsr::sell(&m.q, m.b, 0, 40 * USDC).unwrap();
    let net = gross - (gross as u128 * 100).div_ceil(10_000) as u64;
    expect_custom(&env.sell(&mk, &u, Outcome::Miss, 40 * USDC, net + 1), code(SlippageReturn));
    expect_ok(&env.sell(&mk, &u, Outcome::Miss, 40 * USDC, net));
}

#[test]
fn substituted_accounts_are_rejected() {
    let (mut env, mk) = setup();
    let other = env.create_market(B);
    let u = env.user(&mk, 10_000 * USDC);
    let thief = env.user(&mk, 0);
    let buy = |o: Outcome| holyfake::instruction::UserBuy { outcome: o, amount: USDC, max_cost: u64::MAX };
    use anchor_lang::InstructionData;

    let swap = |env: &Env, mut ix: anchor_lang::solana_program::instruction::Instruction, old: Pubkey, new: Pubkey| {
        let _ = env;
        let meta = ix.accounts.iter_mut().find(|a| a.pubkey == old).expect("account in ix");
        meta.pubkey = new;
        ix
    };

    // Outcome account of the wrong outcome.
    let ix = env.trade_ix(&mk, &u, Outcome::Miss, buy(Outcome::Miss).data());
    let ix = swap(&env, ix, u.outcome[0], u.outcome[1]);
    expect_custom(&env.send(ix, &[&u.kp]), code(InvalidMarketParams));

    // Another market's vault or mint.
    let ix = env.trade_ix(&mk, &u, Outcome::Miss, buy(Outcome::Miss).data());
    let ix = swap(&env, ix, mk.vault, other.vault);
    expect_custom(&env.send(ix, &[&u.kp]), anchor(AnchorError::ConstraintSeeds));
    let ix = env.trade_ix(&mk, &u, Outcome::Miss, buy(Outcome::Miss).data());
    let ix = swap(&env, ix, mk.mints[0], other.mints[0]);
    expect_custom(&env.send(ix, &[&u.kp]), anchor(AnchorError::ConstraintSeeds));

    // A fee vault the attacker owns.
    let fake_fees = env.token_account(env.usdc_mint, thief.key(), 0);
    let ix = env.trade_ix(&mk, &u, Outcome::Miss, buy(Outcome::Miss).data());
    let fee_vault = env.fee_vault;
    let ix = swap(&env, ix, fee_vault, fake_fees);
    expect_custom(&env.send(ix, &[&u.kp]), anchor(AnchorError::ConstraintSeeds));

    // Paying from someone else's USDC account.
    let ix = env.trade_ix(&mk, &thief, Outcome::Miss, buy(Outcome::Miss).data());
    let ix = swap(&env, ix, thief.usdc, u.usdc);
    expect_custom(&env.send(ix, &[&thief.kp]), anchor(AnchorError::ConstraintTokenOwner));

    // Selling or redeeming someone else's tokens.
    expect_ok(&env.buy(&mk, &u, Outcome::Hold, 10 * USDC, u64::MAX));
    let sell = holyfake::instruction::UserSell { outcome: Outcome::Hold, amount: USDC, min_return: 0 }.data();
    let ix = env.trade_ix(&mk, &thief, Outcome::Hold, sell);
    let ix = swap(&env, ix, thief.outcome[1], u.outcome[1]);
    expect_custom(&env.send(ix, &[&thief.kp]), anchor(AnchorError::ConstraintTokenOwner));

    // A USDC account of a different mint.
    let fake_mint = Pubkey::new_unique();
    env.put_mint(fake_mint, 6);
    let fake_usdc = env.token_account(fake_mint, thief.key(), 1_000 * USDC);
    let ix = env.trade_ix(&mk, &thief, Outcome::Miss, buy(Outcome::Miss).data());
    let ix = swap(&env, ix, thief.usdc, fake_usdc);
    expect_custom(&env.send(ix, &[&thief.kp]), anchor(AnchorError::ConstraintTokenMint));

    // The user must sign.
    let mut ix = env.trade_ix(&mk, &u, Outcome::Miss, buy(Outcome::Miss).data());
    ix.accounts[0].is_signer = false;
    assert!(env.send(ix, &[&thief.kp]).is_err());
    env.assert_vault_covers_max_supply(&mk);
}
