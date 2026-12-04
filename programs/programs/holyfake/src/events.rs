use anchor_lang::prelude::*;

use crate::state::Outcome;

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub token_mint: Pubkey,
    pub open_ts: i64,
    pub close_ts: i64,
    pub k_bps: u16,
    pub duration_sec: u32,
    pub b: u64,
    /// USDC moved from the treasury to the vault.
    pub subsidy: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum TradeKind {
    Buy { outcome: Outcome },
    Sell { outcome: Outcome },
    MintSet,
    MergeSet,
}

/// Every buy, sell, mint set and merge set.
#[event]
pub struct Traded {
    pub market: Pubkey,
    pub user: Pubkey,
    pub kind: TradeKind,
    /// Outcome tokens moved (of each outcome for a set).
    pub amount: u64,
    /// USDC into the vault (buy, mint set) or out of it (sell, merge set), fee excluded.
    pub usdc: u64,
    pub fee: u64,
    /// LMSR state after the trade.
    pub q: [i64; 3],
}

#[event]
pub struct OutcomeProposed {
    pub market: Pubkey,
    pub outcome: Outcome,
    pub settle_price: u128,
    pub settle_proof_hash: [u8; 32],
    pub challenge_ends_at: i64,
    /// True when the admin overrode the resolver's proposal.
    pub by_admin: bool,
}

#[event]
pub struct MarketFlagged {
    pub market: Pubkey,
}

#[event]
pub struct MarketVoided {
    pub market: Pubkey,
    pub p_close: [u128; 3],
}

#[event]
pub struct MarketFinalized {
    pub market: Pubkey,
    pub outcome: Outcome,
}

/// Fees moved from the fee vault to the treasury.
#[event]
pub struct FeesWithdrawn {
    pub treasury: Pubkey,
    pub amount: u64,
}

/// Surplus moved from a resolved market's vault to the treasury.
#[event]
pub struct MarketSwept {
    pub market: Pubkey,
    pub treasury: Pubkey,
    pub amount: u64,
    /// What the vault still holds for token holders.
    pub liability: u64,
}

#[event]
pub struct Redeemed {
    pub market: Pubkey,
    pub user: Pubkey,
    pub outcome: Outcome,
    pub amount: u64,
    pub payout: u64,
}
