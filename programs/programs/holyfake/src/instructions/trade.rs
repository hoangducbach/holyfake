use anchor_lang::prelude::*;
use anchor_spl::token::TokenAccount;

use crate::error::HolyfakeError;
use crate::events::{TradeKind, Traded};
// Glob import: the Accounts derive of a struct that nests `MarketTokens`
// needs the modules and `MarketTokensBumps` that derive generated beside it.
use crate::instructions::common::*;
use crate::lmsr;
use crate::state::*;

#[derive(Accounts)]
pub struct UserTrade<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    pub market: MarketTokens<'info>,
    #[account(mut, seeds = [FEE_VAULT_SEED], bump = config.fee_vault_bump)]
    pub fee_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    /// The user's account for the traded outcome; its mint is checked in the handler.
    #[account(mut, token::authority = user)]
    pub user_outcome: Box<Account<'info, TokenAccount>>,
}

impl UserTrade<'_> {
    fn check(&self, outcome: Outcome, amount: u64, now: i64) -> Result<()> {
        self.market.market.require_trading(now)?;
        require!(amount > 0, HolyfakeError::ZeroAmount);
        require!(amount <= self.config.max_trade_amount, HolyfakeError::TradeLimitExceeded);
        require_keys_eq!(
            self.user_outcome.mint,
            self.market.mint(outcome).key(),
            HolyfakeError::InvalidMarketParams
        );
        Ok(())
    }

    /// ceil(usdc · fee_bps / 10_000).
    fn fee(&self, usdc: u64) -> Result<u64> {
        let fee = (u128::from(usdc) * u128::from(self.config.fee_bps)).div_ceil(10_000);
        u64::try_from(fee).map_err(|_| error!(HolyfakeError::MathOverflow))
    }
}

pub(crate) fn user_buy(ctx: Context<UserTrade>, outcome: Outcome, amount: u64, max_cost: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = ctx.accounts;
    a.check(outcome, amount, now)?;

    let (cost, q) = lmsr::buy(&a.market.market.q, a.market.market.b, outcome.index(), amount)
        .map_err(|_| HolyfakeError::MathOverflow)?;
    let fee = a.fee(cost)?;
    let total = cost.checked_add(fee).ok_or(HolyfakeError::MathOverflow)?;
    require!(total <= max_cost, HolyfakeError::SlippageCost);

    a.market.deposit(&a.user_usdc, &a.user, cost)?;
    transfer(&a.market.token_program, &a.user_usdc, &a.fee_vault, a.user.to_account_info(), fee, None)?;
    a.market.mint_to(outcome, &a.user_outcome, amount)?;
    a.market.market.q = q;
    a.market.require_solvent()?;

    emit!(Traded {
        market: a.market.market.key(),
        user: a.user.key(),
        kind: TradeKind::Buy { outcome },
        amount,
        usdc: cost,
        fee,
        q,
    });
    Ok(())
}

pub(crate) fn user_sell(ctx: Context<UserTrade>, outcome: Outcome, amount: u64, min_return: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = ctx.accounts;
    a.check(outcome, amount, now)?;

    let (gross, q) = lmsr::sell(&a.market.market.q, a.market.market.b, outcome.index(), amount)
        .map_err(|_| HolyfakeError::MathOverflow)?;
    let fee = a.fee(gross)?;
    let net = gross.checked_sub(fee).ok_or(HolyfakeError::MathOverflow)?;
    // Never burn tokens for nothing: dust sells (gross 0, or all of it fee) fail.
    require!(net > 0, HolyfakeError::ZeroAmount);
    require!(net >= min_return, HolyfakeError::SlippageReturn);

    a.market.burn(outcome, &a.user_outcome, &a.user, amount)?;
    a.market.pay_out(&a.user_usdc, net)?;
    with_market_seeds(&a.market.market, |seeds| {
        transfer(
            &a.market.token_program,
            &a.market.vault,
            &a.fee_vault,
            a.market.market.to_account_info(),
            fee,
            Some(seeds),
        )
    })?;
    a.market.market.q = q;
    a.market.require_solvent()?;

    emit!(Traded {
        market: a.market.market.key(),
        user: a.user.key(),
        kind: TradeKind::Sell { outcome },
        amount,
        usdc: net,
        fee,
        q,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct UserSet<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    pub market: MarketTokens<'info>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = market.mint_miss, token::authority = user)]
    pub user_miss: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = market.mint_hold, token::authority = user)]
    pub user_hold: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = market.mint_fake, token::authority = user)]
    pub user_fake: Box<Account<'info, TokenAccount>>,
}

impl<'info> UserSet<'info> {
    fn user_accounts(&self) -> [(Outcome, &Account<'info, TokenAccount>); 3] {
        [
            (Outcome::Miss, &self.user_miss),
            (Outcome::Hold, &self.user_hold),
            (Outcome::Fake, &self.user_fake),
        ]
    }

    fn emit(&self, kind: TradeKind, amount: u64) {
        emit!(Traded {
            market: self.market.market.key(),
            user: self.user.key(),
            kind,
            amount,
            usdc: amount,
            fee: 0,
            q: self.market.market.q,
        });
    }
}

/// Pay `amount` USDC, receive `amount` of each outcome. No fee.
pub(crate) fn user_mint_set(ctx: Context<UserSet>, amount: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = ctx.accounts;
    a.market.market.require_trading(now)?;
    require!(amount > 0, HolyfakeError::ZeroAmount);

    a.market.deposit(&a.user_usdc, &a.user, amount)?;
    for (outcome, to) in a.user_accounts() {
        a.market.mint_to(outcome, to, amount)?;
    }
    a.market.require_solvent()?;
    a.emit(TradeKind::MintSet, amount);
    Ok(())
}

/// Burn `amount` of each outcome, receive `amount` USDC. No fee. Only while Open.
pub(crate) fn user_merge_set(ctx: Context<UserSet>, amount: u64) -> Result<()> {
    let a = ctx.accounts;
    require!(a.market.market.state == MarketState::Open, HolyfakeError::MarketNotOpen);
    require!(amount > 0, HolyfakeError::ZeroAmount);

    for (outcome, from) in a.user_accounts() {
        a.market.burn(outcome, from, &a.user, amount)?;
    }
    a.market.pay_out(&a.user_usdc, amount)?;
    a.market.require_solvent()?;
    a.emit(TradeKind::MergeSet, amount);
    Ok(())
}
