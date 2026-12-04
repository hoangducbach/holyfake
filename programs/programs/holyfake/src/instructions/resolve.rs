use anchor_lang::prelude::*;

use crate::error::HolyfakeError;
use crate::events::{MarketFinalized, MarketFlagged, MarketVoided, OutcomeProposed};
use crate::state::*;

#[derive(Accounts)]
pub struct ResolverAction<'info> {
    pub resolver: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = resolver @ HolyfakeError::NotResolver)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [
            MARKET_SEED,
            market.token_mint.as_ref(),
            &market.open_ts.to_le_bytes(),
            &market.k_bps.to_le_bytes(),
            &market.duration_sec.to_le_bytes(),
        ],
        bump = market.bump,
    )]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct AdminAction<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ HolyfakeError::NotAdmin)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [
            MARKET_SEED,
            market.token_mint.as_ref(),
            &market.open_ts.to_le_bytes(),
            &market.k_bps.to_le_bytes(),
            &market.duration_sec.to_le_bytes(),
        ],
        bump = market.bump,
    )]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct PublicFinalize<'info> {
    #[account(
        mut,
        seeds = [
            MARKET_SEED,
            market.token_mint.as_ref(),
            &market.open_ts.to_le_bytes(),
            &market.k_bps.to_le_bytes(),
            &market.duration_sec.to_le_bytes(),
        ],
        bump = market.bump,
    )]
    pub market: Box<Account<'info, Market>>,
}

/// Permissionless exit for a market nobody resolves. No signer besides the fee payer.
#[derive(Accounts)]
pub struct PublicVoid<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [
            MARKET_SEED,
            market.token_mint.as_ref(),
            &market.open_ts.to_le_bytes(),
            &market.k_bps.to_le_bytes(),
            &market.duration_sec.to_le_bytes(),
        ],
        bump = market.bump,
    )]
    pub market: Box<Account<'info, Market>>,
}

pub(crate) fn public_void_market(ctx: Context<PublicVoid>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let market = &mut ctx.accounts.market;
    market.public_void(now, config.resolve_timeout_sec, config.review_timeout_sec)?;
    emit!(MarketVoided { market: market.key(), p_close: market.p_close });
    Ok(())
}

fn record_settlement(market: &mut Market, settle_price: u128, settle_proof_hash: [u8; 32], by_admin: bool, key: Pubkey) {
    market.settle_price = settle_price;
    market.settle_proof_hash = settle_proof_hash;
    if let MarketState::Proposed { outcome, challenge_ends_at } = market.state {
        emit!(OutcomeProposed {
            market: key,
            outcome,
            settle_price,
            settle_proof_hash,
            challenge_ends_at,
            by_admin,
        });
    }
}

pub(crate) fn resolver_propose_outcome(
    ctx: Context<ResolverAction>,
    outcome: Outcome,
    settle_price: u128,
    settle_proof_hash: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let key = ctx.accounts.market.key();
    let period = ctx.accounts.config.challenge_period_sec;
    let market = &mut ctx.accounts.market;
    market.propose(outcome, now, period)?;
    record_settlement(market, settle_price, settle_proof_hash, false, key);
    Ok(())
}

pub(crate) fn resolver_flag_review(ctx: Context<ResolverAction>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    ctx.accounts.market.flag_review(now)?;
    emit!(MarketFlagged { market: ctx.accounts.market.key() });
    Ok(())
}

pub(crate) fn admin_override_outcome(
    ctx: Context<AdminAction>,
    outcome: Outcome,
    settle_price: u128,
    settle_proof_hash: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let key = ctx.accounts.market.key();
    let period = ctx.accounts.config.challenge_period_sec;
    let market = &mut ctx.accounts.market;
    market.override_outcome(outcome, now, period)?;
    record_settlement(market, settle_price, settle_proof_hash, true, key);
    Ok(())
}

pub(crate) fn admin_void_market(ctx: Context<AdminAction>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    market.admin_void(now)?;
    emit!(MarketVoided { market: market.key(), p_close: market.p_close });
    Ok(())
}

pub(crate) fn public_finalize_market(ctx: Context<PublicFinalize>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let outcome = market.finalize(now)?;
    emit!(MarketFinalized { market: market.key(), outcome });
    Ok(())
}
