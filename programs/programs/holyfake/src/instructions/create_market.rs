use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::error::HolyfakeError;
use crate::events::MarketCreated;
use crate::instructions::common::transfer;
use crate::lmsr;
use crate::solvency::require_solvent;
use crate::state::*;

/// open_ts is the next whole minute after the decision to open (spec section 2);
/// 15 minutes leaves room for a slow transaction without allowing far-future markets.
pub const MAX_OPEN_DELAY_SEC: i64 = 15 * 60;
/// Spec durations are 1 h and 4 h; 24 h bounds a typo.
pub const MAX_DURATION_SEC: u32 = 24 * 60 * 60;

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateMarketArgs {
    pub token_mint: Pubkey,
    pub reference_pool: Pubkey,
    pub open_ts: i64,
    pub k_bps: u16,
    pub duration_sec: u32,
    /// USD × 10^18, stored only.
    pub p0: u128,
    /// USD × 10^18, stored only.
    pub k: u128,
    /// LMSR liquidity in micro-USDC, within lmsr::B_MIN..=lmsr::B_MAX.
    pub b: u64,
    pub open_proof_hash: [u8; 32],
}

#[derive(Accounts)]
#[instruction(args: CreateMarketArgs)]
pub struct ResolverCreateMarket<'info> {
    #[account(mut)]
    pub resolver: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = resolver @ HolyfakeError::NotResolver,
        has_one = usdc_mint,
        has_one = treasury,
    )]
    pub config: Box<Account<'info, Config>>,
    #[account(
        init,
        payer = resolver,
        space = 8 + Market::INIT_SPACE,
        seeds = [
            MARKET_SEED,
            args.token_mint.as_ref(),
            &args.open_ts.to_le_bytes(),
            &args.k_bps.to_le_bytes(),
            &args.duration_sec.to_le_bytes(),
        ],
        bump,
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(
        init,
        payer = resolver,
        seeds = [MINT_SEED, market.key().as_ref(), &[0]],
        bump,
        mint::decimals = OUTCOME_DECIMALS,
        mint::authority = market,
    )]
    pub mint_miss: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = resolver,
        seeds = [MINT_SEED, market.key().as_ref(), &[1]],
        bump,
        mint::decimals = OUTCOME_DECIMALS,
        mint::authority = market,
    )]
    pub mint_hold: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = resolver,
        seeds = [MINT_SEED, market.key().as_ref(), &[2]],
        bump,
        mint::decimals = OUTCOME_DECIMALS,
        mint::authority = market,
    )]
    pub mint_fake: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = resolver,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub treasury: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn resolver_create_market(ctx: Context<ResolverCreateMarket>, args: CreateMarketArgs) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(args.open_ts >= now, HolyfakeError::OpenTsInPast);
    require!(
        args.open_ts - now <= MAX_OPEN_DELAY_SEC
            && args.p0 > 0
            && args.k > args.p0
            && args.k_bps > 0
            && args.duration_sec > 0
            && args.duration_sec <= MAX_DURATION_SEC,
        HolyfakeError::InvalidMarketParams
    );
    require!(
        (lmsr::B_MIN..=lmsr::B_MAX).contains(&args.b),
        HolyfakeError::InvalidMarketParams
    );
    let close_ts = args
        .open_ts
        .checked_add(i64::from(args.duration_sec))
        .ok_or(HolyfakeError::MathOverflow)?;
    let subsidy = lmsr::subsidy(args.b).map_err(|_| HolyfakeError::MathOverflow)?;

    let accounts = ctx.accounts;
    accounts.market.set_inner(Market {
        token_mint: args.token_mint,
        reference_pool: args.reference_pool,
        p0: args.p0,
        k: args.k,
        k_bps: args.k_bps,
        duration_sec: args.duration_sec,
        open_ts: args.open_ts,
        close_ts,
        state: MarketState::Open,
        open_proof_hash: args.open_proof_hash,
        settle_proof_hash: [0; 32],
        settle_price: 0,
        b: args.b,
        q: [0; 3],
        p_close: [0; 3],
        review_started_at: 0,
        bump: ctx.bumps.market,
        vault_bump: ctx.bumps.vault,
        mint_bumps: [ctx.bumps.mint_miss, ctx.bumps.mint_hold, ctx.bumps.mint_fake],
    });

    transfer(
        &accounts.token_program,
        &accounts.treasury,
        &accounts.vault,
        accounts.resolver.to_account_info(),
        subsidy,
        None,
    )?;

    accounts.vault.reload()?;
    require_solvent(&accounts.market.state, accounts.vault.amount, [0; 3], &accounts.market.p_close)?;

    emit!(MarketCreated {
        market: accounts.market.key(),
        token_mint: args.token_mint,
        open_ts: args.open_ts,
        close_ts,
        k_bps: args.k_bps,
        duration_sec: args.duration_sec,
        b: args.b,
        subsidy,
    });
    Ok(())
}
