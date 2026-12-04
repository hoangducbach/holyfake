use anchor_lang::prelude::*;

use crate::error::HolyfakeError;
use crate::lmsr;

pub const CONFIG_SEED: &[u8] = b"config:";
pub const MARKET_SEED: &[u8] = b"market:";
pub const MINT_SEED: &[u8] = b"mint:";
pub const VAULT_SEED: &[u8] = b"vault:";
pub const FEE_VAULT_SEED: &[u8] = b"fees:";

/// Outcome tokens are 6-decimal, like USDC, so 1 token pays 1 USDC.
pub const OUTCOME_DECIMALS: u8 = 6;

/// Upper bound on the trading fee: 10%.
pub const MAX_FEE_BPS: u16 = 1_000;

/// The three outcomes. A Borsh enum, so an index outside 0..3 cannot be decoded.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum Outcome {
    /// Price never touched K before the deadline.
    Miss,
    /// Price touched K and settled at or above K.
    Hold,
    /// Price touched K and settled below K.
    Fake,
}

impl Outcome {
    pub const ALL: [Outcome; 3] = [Outcome::Miss, Outcome::Hold, Outcome::Fake];

    pub fn index(self) -> usize {
        self as usize
    }
}

/// Market lifecycle. Each variant carries only what is valid in that state.
///
/// ```text
/// Open ──(close_ts passed)──> Proposed ──(challenge over, anyone)──> Finalized
///   │                          │   ▲   └──(admin, inside challenge)──> Voided
///   │   (flag, inside challenge) ▼ │ (resolver proposes again)
///   ├──(close_ts passed)──> UnderReview ──(admin, or anyone after review timeout)──> Voided
///   └──(anyone, close_ts + resolve timeout)──> Voided
/// ```
/// An admin override keeps the state Proposed and restarts the challenge period.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum MarketState {
    Open,
    Proposed { outcome: Outcome, challenge_ends_at: i64 },
    UnderReview,
    Finalized { outcome: Outcome },
    Voided,
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub resolver: Pubkey,
    pub usdc_mint: Pubkey,
    /// USDC token account the market subsidy comes from; the resolver signs for it.
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub challenge_period_sec: i64,
    /// Largest outcome-token amount (base units) one buy or sell may move.
    pub max_trade_amount: u64,
    /// Anyone may void a market still Open this long after close_ts.
    pub resolve_timeout_sec: i64,
    /// Anyone may void a market UnderReview this long after it was flagged.
    pub review_timeout_sec: i64,
    pub bump: u8,
    pub fee_vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub token_mint: Pubkey,
    pub reference_pool: Pubkey,
    /// Opening price and level, USD × 10^18. Stored for clients; never computed on.
    pub p0: u128,
    pub k: u128,
    pub k_bps: u16,
    pub duration_sec: u32,
    pub open_ts: i64,
    pub close_ts: i64,
    pub state: MarketState,
    pub open_proof_hash: [u8; 32],
    pub settle_proof_hash: [u8; 32],
    /// Settle price, USD × 10^18. Stored only.
    pub settle_price: u128,
    /// LMSR liquidity in micro-USDC.
    pub b: u64,
    /// Net outcome tokens issued by the LMSR. Negative after users sell tokens
    /// they got from a mint set.
    pub q: [i64; 3],
    /// Prices frozen when the market leaves `Open`, Q64.64, Σ ≤ 1.
    pub p_close: [u128; 3],
    /// When the market last entered UnderReview; 0 if never.
    pub review_started_at: i64,
    pub bump: u8,
    pub vault_bump: u8,
    pub mint_bumps: [u8; 3],
}

impl Market {
    /// Trading window: Open, and open_ts <= now < close_ts.
    pub fn require_trading(&self, now: i64) -> Result<()> {
        require!(self.state == MarketState::Open, HolyfakeError::MarketNotOpen);
        require!(now >= self.open_ts, HolyfakeError::TradingNotOpen);
        require!(now < self.close_ts, HolyfakeError::TradingClosed);
        Ok(())
    }

    /// Leaving Open: trading must be over; freeze the closing prices.
    fn leave_open(&mut self, now: i64) -> Result<()> {
        require!(now >= self.close_ts, HolyfakeError::MarketNotClosed);
        self.p_close = lmsr::prices(&self.q, self.b).map_err(|_| HolyfakeError::MathOverflow)?;
        Ok(())
    }

    fn challenge_end(now: i64, challenge_period_sec: i64) -> Result<i64> {
        Ok(now.checked_add(challenge_period_sec).ok_or(HolyfakeError::MathOverflow)?)
    }

    /// Open (after close) or UnderReview → Proposed.
    pub fn propose(&mut self, outcome: Outcome, now: i64, challenge_period_sec: i64) -> Result<()> {
        match self.state {
            MarketState::Open => self.leave_open(now)?,
            MarketState::UnderReview => {}
            _ => return err!(HolyfakeError::InvalidTransition),
        }
        let challenge_ends_at = Self::challenge_end(now, challenge_period_sec)?;
        self.state = MarketState::Proposed { outcome, challenge_ends_at };
        Ok(())
    }

    /// Open (after close), or Proposed inside its challenge period → UnderReview.
    pub fn flag_review(&mut self, now: i64) -> Result<()> {
        match self.state {
            MarketState::Open => self.leave_open(now)?,
            MarketState::Proposed { challenge_ends_at, .. } if now < challenge_ends_at => {}
            MarketState::Proposed { .. } => return err!(HolyfakeError::ChallengePeriodOver),
            _ => return err!(HolyfakeError::InvalidTransition),
        }
        self.state = MarketState::UnderReview;
        self.review_started_at = now;
        Ok(())
    }

    /// Proposed → Proposed with a new outcome, only inside the challenge
    /// period. The challenge period starts again, so the new outcome can be
    /// challenged for as long as a fresh proposal.
    pub fn override_outcome(&mut self, outcome: Outcome, now: i64, challenge_period_sec: i64) -> Result<()> {
        match self.state {
            MarketState::Proposed { challenge_ends_at, .. } if now < challenge_ends_at => {
                let challenge_ends_at = Self::challenge_end(now, challenge_period_sec)?;
                self.state = MarketState::Proposed { outcome, challenge_ends_at };
                Ok(())
            }
            MarketState::Proposed { .. } => err!(HolyfakeError::ChallengePeriodOver),
            _ => err!(HolyfakeError::InvalidTransition),
        }
    }

    /// Admin: UnderReview, or Proposed inside its challenge period → Voided.
    /// p_close was frozen when the market left Open.
    pub fn admin_void(&mut self, now: i64) -> Result<()> {
        match self.state {
            MarketState::UnderReview => {}
            MarketState::Proposed { challenge_ends_at, .. } if now < challenge_ends_at => {}
            MarketState::Proposed { .. } => return err!(HolyfakeError::ChallengePeriodOver),
            _ => return err!(HolyfakeError::InvalidTransition),
        }
        self.state = MarketState::Voided;
        Ok(())
    }

    /// Anyone: Open at close_ts + resolve timeout (freezes p_close first, like
    /// every exit from Open), or UnderReview for the review timeout → Voided.
    pub fn public_void(&mut self, now: i64, resolve_timeout_sec: i64, review_timeout_sec: i64) -> Result<()> {
        let since = |start: i64, timeout: i64| -> Result<bool> {
            Ok(now >= start.checked_add(timeout).ok_or(HolyfakeError::MathOverflow)?)
        };
        match self.state {
            MarketState::Open => {
                require!(since(self.close_ts, resolve_timeout_sec)?, HolyfakeError::TimeoutNotReached);
                self.leave_open(now)?;
            }
            MarketState::UnderReview => {
                require!(since(self.review_started_at, review_timeout_sec)?, HolyfakeError::TimeoutNotReached);
            }
            _ => return err!(HolyfakeError::InvalidTransition),
        }
        self.state = MarketState::Voided;
        Ok(())
    }

    /// Proposed → Finalized once the challenge period is over.
    pub fn finalize(&mut self, now: i64) -> Result<Outcome> {
        match self.state {
            MarketState::Proposed { outcome, challenge_ends_at } if now >= challenge_ends_at => {
                self.state = MarketState::Finalized { outcome };
                Ok(outcome)
            }
            MarketState::Proposed { .. } => err!(HolyfakeError::ChallengePeriodActive),
            _ => err!(HolyfakeError::InvalidTransition),
        }
    }
}