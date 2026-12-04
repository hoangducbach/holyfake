//! The vault check run at the end of every instruction that moves tokens.
//! It reads real balances and supplies and uses no LMSR math, so a bug in the
//! pricing code shows up here as a failed transaction instead of a loss.

use anchor_lang::prelude::*;

use crate::error::HolyfakeError;
use crate::state::MarketState;

/// Most USDC the vault can still be asked to pay out in this state.
pub fn liability(state: &MarketState, supply: [u64; 3], p_close: &[u128; 3]) -> Result<u64> {
    Ok(match state {
        // Before resolution any outcome may win: the largest supply.
        MarketState::Open | MarketState::Proposed { .. } | MarketState::UnderReview => {
            supply.into_iter().max().unwrap_or(0)
        }
        // Losing tokens are worth nothing.
        MarketState::Finalized { outcome } => supply[outcome.index()],
        // Each holder gets floor(amount · p), so the sum of floors is at most this.
        MarketState::Voided => {
            let mut total: u128 = 0;
            for (s, p) in supply.iter().zip(p_close.iter()) {
                let owed = (*s as u128).checked_mul(*p).ok_or(HolyfakeError::MathOverflow)?;
                total = total.checked_add(owed).ok_or(HolyfakeError::MathOverflow)?;
            }
            u64::try_from(total >> 64).map_err(|_| HolyfakeError::MathOverflow)?
        }
    })
}

pub fn require_solvent(
    state: &MarketState,
    vault_balance: u64,
    supply: [u64; 3],
    p_close: &[u128; 3],
) -> Result<()> {
    require!(
        vault_balance >= liability(state, supply, p_close)?,
        HolyfakeError::Insolvent
    );
    Ok(())
}
