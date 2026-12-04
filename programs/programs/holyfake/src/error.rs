use anchor_lang::prelude::*;

#[error_code]
pub enum HolyfakeError {
    #[msg("Signer is not the admin")]
    NotAdmin,
    #[msg("Signer is not the resolver")]
    NotResolver,
    #[msg("Signer is not the program's upgrade authority")]
    NotUpgradeAuthority,
    #[msg("Invalid config value")]
    InvalidConfig,
    #[msg("Invalid market parameters")]
    InvalidMarketParams,
    #[msg("open_ts is in the past")]
    OpenTsInPast,
    #[msg("Market is not open")]
    MarketNotOpen,
    #[msg("Trading closed at close_ts")]
    TradingClosed,
    #[msg("Market has not reached close_ts")]
    MarketNotClosed,
    #[msg("Transition not allowed from the current state")]
    InvalidTransition,
    #[msg("Challenge period is over")]
    ChallengePeriodOver,
    #[msg("Challenge period is still running")]
    ChallengePeriodActive,
    #[msg("Market is not finalized or voided")]
    NotRedeemable,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Amount exceeds the per-trade limit")]
    TradeLimitExceeded,
    #[msg("Cost exceeds max_cost")]
    SlippageCost,
    #[msg("Return is below min_return")]
    SlippageReturn,
    #[msg("Arithmetic overflow or value out of range")]
    MathOverflow,
    #[msg("Vault holds less than the market owes")]
    Insolvent,
    // New variants go last so existing error codes stay stable.
    #[msg("Trading has not started: open_ts not reached")]
    TradingNotOpen,
    #[msg("The timeout that allows this has not passed")]
    TimeoutNotReached,
}
