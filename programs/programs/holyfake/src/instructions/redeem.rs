use anchor_lang::prelude::*;
use anchor_spl::token::TokenAccount;

use crate::error::HolyfakeError;
use crate::events::Redeemed;
// Glob import: the nested `MarketTokens` group needs its generated modules in scope.
use crate::instructions::common::*;
use crate::state::*;

#[derive(Accounts)]
pub struct UserRedeem<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    pub market: MarketTokens<'info>,
    #[account(mut, token::mint = config.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    /// Its mint is checked in the handler against the outcome redeemed.
    #[account(mut, token::authority = user)]
    pub user_outcome: Box<Account<'info, TokenAccount>>,
}

/// USDC owed for `amount` tokens of `outcome` in a resolved market.
pub fn payout(state: &MarketState, p_close: &[u128; 3], outcome: Outcome, amount: u64) -> Result<u64> {
    match *state {
        MarketState::Finalized { outcome: winner } => Ok(if outcome == winner { amount } else { 0 }),
        MarketState::Voided => {
            let owed = (u128::from(amount) * p_close[outcome.index()]) >> 64;
            u64::try_from(owed).map_err(|_| error!(HolyfakeError::MathOverflow))
        }
        _ => err!(HolyfakeError::NotRedeemable),
    }
}

/// Burns `amount` of `outcome` and pays what it is worth. Losing tokens burn for 0.
pub(crate) fn user_redeem(ctx: Context<UserRedeem>, outcome: Outcome, amount: u64) -> Result<()> {
    let a = ctx.accounts;
    require!(amount > 0, HolyfakeError::ZeroAmount);
    require_keys_eq!(
        a.user_outcome.mint,
        a.market.mint(outcome).key(),
        HolyfakeError::InvalidMarketParams
    );
    let paid = payout(&a.market.market.state, &a.market.market.p_close, outcome, amount)?;
    // A losing token of a finalized market burns for 0 by design. In a voided
    // market a 0 payout means dust (or a price that rounded to 0): refuse to burn.
    if a.market.market.state == MarketState::Voided {
        require!(paid > 0, HolyfakeError::ZeroAmount);
    }

    a.market.burn(outcome, &a.user_outcome, &a.user, amount)?;
    a.market.pay_out(&a.user_usdc, paid)?;
    a.market.require_solvent()?;

    emit!(Redeemed {
        market: a.market.market.key(),
        user: a.user.key(),
        outcome,
        amount,
        payout: paid,
    });
    Ok(())
}
