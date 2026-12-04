//! Holyfake: three-outcome prediction markets on a token's pump.
//! See docs/spec.md section 6.
#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;

pub mod error;
pub mod events;
pub mod instructions;
pub mod lmsr;
pub mod solvency;
pub mod state;

pub use instructions::*;
pub use state::{MarketState, Outcome};

declare_id!("2vi4V25TgC1Ri1bM63UYXixd8fahfz6GPR27e854TAJW");

#[program]
pub mod holyfake {
    use super::*;

    pub fn admin_init_config(ctx: Context<AdminInitConfig>, args: InitConfigArgs) -> Result<()> {
        instructions::config::admin_init_config(ctx, args)
    }

    pub fn resolver_create_market(ctx: Context<ResolverCreateMarket>, args: CreateMarketArgs) -> Result<()> {
        instructions::create_market::resolver_create_market(ctx, args)
    }

    pub fn user_buy(ctx: Context<UserTrade>, outcome: Outcome, amount: u64, max_cost: u64) -> Result<()> {
        instructions::trade::user_buy(ctx, outcome, amount, max_cost)
    }

    pub fn user_sell(ctx: Context<UserTrade>, outcome: Outcome, amount: u64, min_return: u64) -> Result<()> {
        instructions::trade::user_sell(ctx, outcome, amount, min_return)
    }

    pub fn user_mint_set(ctx: Context<UserSet>, amount: u64) -> Result<()> {
        instructions::trade::user_mint_set(ctx, amount)
    }

    pub fn user_merge_set(ctx: Context<UserSet>, amount: u64) -> Result<()> {
        instructions::trade::user_merge_set(ctx, amount)
    }

    pub fn resolver_propose_outcome(
        ctx: Context<ResolverAction>,
        outcome: Outcome,
        settle_price: u128,
        settle_proof_hash: [u8; 32],
    ) -> Result<()> {
        instructions::resolve::resolver_propose_outcome(ctx, outcome, settle_price, settle_proof_hash)
    }

    pub fn resolver_flag_review(ctx: Context<ResolverAction>) -> Result<()> {
        instructions::resolve::resolver_flag_review(ctx)
    }

    pub fn admin_override_outcome(
        ctx: Context<AdminAction>,
        outcome: Outcome,
        settle_price: u128,
        settle_proof_hash: [u8; 32],
    ) -> Result<()> {
        instructions::resolve::admin_override_outcome(ctx, outcome, settle_price, settle_proof_hash)
    }

    pub fn admin_void_market(ctx: Context<AdminAction>) -> Result<()> {
        instructions::resolve::admin_void_market(ctx)
    }

    pub fn public_void_market(ctx: Context<PublicVoid>) -> Result<()> {
        instructions::resolve::public_void_market(ctx)
    }

    pub fn admin_withdraw_fees(ctx: Context<AdminWithdrawFees>) -> Result<()> {
        instructions::treasury::admin_withdraw_fees(ctx)
    }

    pub fn admin_sweep_market(ctx: Context<AdminSweepMarket>) -> Result<()> {
        instructions::treasury::admin_sweep_market(ctx)
    }

    pub fn public_finalize_market(ctx: Context<PublicFinalize>) -> Result<()> {
        instructions::resolve::public_finalize_market(ctx)
    }

    pub fn user_redeem(ctx: Context<UserRedeem>, outcome: Outcome, amount: u64) -> Result<()> {
        instructions::redeem::user_redeem(ctx, outcome, amount)
    }
}
