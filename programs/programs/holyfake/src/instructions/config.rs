use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::error::HolyfakeError;
use crate::program::Holyfake;
use crate::state::*;

/// Longest challenge period the config accepts: 7 days.
const MAX_CHALLENGE_PERIOD_SEC: i64 = 7 * 24 * 60 * 60;

/// Bounds on both permissionless-void timeouts. At least an hour, so the
/// resolver's normal settle (close + 2 min, review after 30 min of failures)
/// always comes first; at most 30 days, so funds are never stuck for longer.
const MIN_TIMEOUT_SEC: i64 = 60 * 60;
const MAX_TIMEOUT_SEC: i64 = 30 * 24 * 60 * 60;

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitConfigArgs {
    pub resolver: Pubkey,
    pub fee_bps: u16,
    pub challenge_period_sec: i64,
    pub max_trade_amount: u64,
    pub resolve_timeout_sec: i64,
    pub review_timeout_sec: i64,
}

/// Only the program's upgrade authority can create the config, so nobody can
/// front-run the first call and make themselves admin.
#[derive(Accounts)]
#[instruction(args: InitConfigArgs)]
pub struct AdminInitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Box<Account<'info, Config>>,
    #[account(
        init,
        payer = admin,
        seeds = [FEE_VAULT_SEED],
        bump,
        token::mint = usdc_mint,
        token::authority = config,
    )]
    pub fee_vault: Box<Account<'info, TokenAccount>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(
        token::mint = usdc_mint,
        constraint = treasury.owner == args.resolver @ HolyfakeError::InvalidConfig,
    )]
    pub treasury: Box<Account<'info, TokenAccount>>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, Holyfake>,
    #[account(
        constraint = program_data.upgrade_authority_address == Some(admin.key())
            @ HolyfakeError::NotUpgradeAuthority,
    )]
    pub program_data: Account<'info, ProgramData>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn admin_init_config(ctx: Context<AdminInitConfig>, args: InitConfigArgs) -> Result<()> {
    require!(ctx.accounts.usdc_mint.decimals == OUTCOME_DECIMALS, HolyfakeError::InvalidConfig);
    require!(args.fee_bps <= MAX_FEE_BPS, HolyfakeError::InvalidConfig);
    require!(
        (1..=MAX_CHALLENGE_PERIOD_SEC).contains(&args.challenge_period_sec),
        HolyfakeError::InvalidConfig
    );
    require!(args.max_trade_amount > 0, HolyfakeError::InvalidConfig);
    require!(
        (MIN_TIMEOUT_SEC..=MAX_TIMEOUT_SEC).contains(&args.resolve_timeout_sec)
            && (MIN_TIMEOUT_SEC..=MAX_TIMEOUT_SEC).contains(&args.review_timeout_sec),
        HolyfakeError::InvalidConfig
    );

    ctx.accounts.config.set_inner(Config {
        admin: ctx.accounts.admin.key(),
        resolver: args.resolver,
        usdc_mint: ctx.accounts.usdc_mint.key(),
        treasury: ctx.accounts.treasury.key(),
        fee_bps: args.fee_bps,
        challenge_period_sec: args.challenge_period_sec,
        max_trade_amount: args.max_trade_amount,
        resolve_timeout_sec: args.resolve_timeout_sec,
        review_timeout_sec: args.review_timeout_sec,
        bump: ctx.bumps.config,
        fee_vault_bump: ctx.bumps.fee_vault,
    });
    Ok(())
}
