//! Protocol funds: trading fees, and what is left in a resolved market's vault
//! once every holder is covered. Both go to the treasury stored in Config.

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::error::HolyfakeError;
use crate::events::{FeesWithdrawn, MarketSwept};
// Glob import: the nested `MarketTokens` group needs its generated modules in scope.
use crate::instructions::common::*;
use crate::solvency::liability;
use crate::state::*;

#[derive(Accounts)]
pub struct AdminWithdrawFees<'info> {
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ HolyfakeError::NotAdmin,
        has_one = treasury,
    )]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [FEE_VAULT_SEED], bump = config.fee_vault_bump)]
    pub fee_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint)]
    pub treasury: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

/// Moves the whole fee vault balance to the treasury, signed by the Config PDA.
pub(crate) fn admin_withdraw_fees(ctx: Context<AdminWithdrawFees>) -> Result<()> {
    let a = ctx.accounts;
    let amount = a.fee_vault.amount;
    let bump = [a.config.bump];
    let seeds: &[&[u8]] = &[CONFIG_SEED, &bump];
    transfer(&a.token_program, &a.fee_vault, &a.treasury, a.config.to_account_info(), amount, Some(&[seeds]))?;
    emit!(FeesWithdrawn { treasury: a.treasury.key(), amount });
    Ok(())
}

#[derive(Accounts)]
pub struct AdminSweepMarket<'info> {
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ HolyfakeError::NotAdmin,
        has_one = treasury,
    )]
    pub config: Box<Account<'info, Config>>,
    pub market: MarketTokens<'info>,
    #[account(mut, token::mint = config.usdc_mint)]
    pub treasury: Box<Account<'info, TokenAccount>>,
}

/// Finalized or Voided only: moves `vault − liability` to the treasury, where
/// liability is exactly what the solvency check demands in that state, then
/// runs the solvency check. Holders who have not redeemed are still covered.
pub(crate) fn admin_sweep_market(ctx: Context<AdminSweepMarket>) -> Result<()> {
    let a = ctx.accounts;
    let m = &a.market;
    require!(
        matches!(m.market.state, MarketState::Finalized { .. } | MarketState::Voided),
        HolyfakeError::InvalidTransition
    );
    let owed = liability(
        &m.market.state,
        [m.mint_miss.supply, m.mint_hold.supply, m.mint_fake.supply],
        &m.market.p_close,
    )?;
    let amount = m.vault.amount.checked_sub(owed).ok_or(HolyfakeError::Insolvent)?;
    a.market.pay_out(&a.treasury, amount)?;
    a.market.require_solvent()?;
    emit!(MarketSwept { market: a.market.market.key(), treasury: a.treasury.key(), amount, liability: owed });
    Ok(())
}
