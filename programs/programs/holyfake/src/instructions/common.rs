use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

use crate::solvency::require_solvent;
use crate::state::*;

/// A market with its three outcome mints and its vault, every address checked
/// against its PDA seeds and stored bump.
#[derive(Accounts)]
pub struct MarketTokens<'info> {
    #[account(
        mut,
        seeds = [
            MARKET_SEED,
            market.token_mint.as_ref(),
            &market.open_ts.to_le_bytes(),
            &market.k_bps.to_le_bytes(),
            &market.duration_sec.to_le_bytes(),
        ],
        bump = market.bump,
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, seeds = [MINT_SEED, market.key().as_ref(), &[0]], bump = market.mint_bumps[0])]
    pub mint_miss: Box<Account<'info, Mint>>,
    #[account(mut, seeds = [MINT_SEED, market.key().as_ref(), &[1]], bump = market.mint_bumps[1])]
    pub mint_hold: Box<Account<'info, Mint>>,
    #[account(mut, seeds = [MINT_SEED, market.key().as_ref(), &[2]], bump = market.mint_bumps[2])]
    pub mint_fake: Box<Account<'info, Mint>>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

/// Runs `f` with the market PDA's signer seeds.
pub fn with_market_seeds<R>(market: &Market, f: impl FnOnce(&[&[&[u8]]]) -> R) -> R {
    let open_ts = market.open_ts.to_le_bytes();
    let k_bps = market.k_bps.to_le_bytes();
    let duration = market.duration_sec.to_le_bytes();
    let bump = [market.bump];
    let seeds: &[&[u8]] = &[
        MARKET_SEED,
        market.token_mint.as_ref(),
        &open_ts,
        &k_bps,
        &duration,
        &bump,
    ];
    f(&[seeds])
}

impl<'info> MarketTokens<'info> {
    pub fn mint(&self, outcome: Outcome) -> &Account<'info, Mint> {
        match outcome {
            Outcome::Miss => &self.mint_miss,
            Outcome::Hold => &self.mint_hold,
            Outcome::Fake => &self.mint_fake,
        }
    }

    /// USDC from `from` (signed by `authority`) into the vault.
    pub fn deposit(
        &self,
        from: &Account<'info, TokenAccount>,
        authority: &Signer<'info>,
        amount: u64,
    ) -> Result<()> {
        transfer(&self.token_program, from, &self.vault, authority.to_account_info(), amount, None)
    }

    /// USDC out of the vault, signed by the market PDA.
    pub fn pay_out(&self, to: &Account<'info, TokenAccount>, amount: u64) -> Result<()> {
        with_market_seeds(&self.market, |seeds| {
            transfer(
                &self.token_program,
                &self.vault,
                to,
                self.market.to_account_info(),
                amount,
                Some(seeds),
            )
        })
    }

    pub fn mint_to(
        &self,
        outcome: Outcome,
        to: &Account<'info, TokenAccount>,
        amount: u64,
    ) -> Result<()> {
        if amount == 0 {
            return Ok(());
        }
        with_market_seeds(&self.market, |seeds| {
            token::mint_to(
                CpiContext::new_with_signer(
                    self.token_program.key(),
                    MintTo {
                        mint: self.mint(outcome).to_account_info(),
                        to: to.to_account_info(),
                        authority: self.market.to_account_info(),
                    },
                    seeds,
                ),
                amount,
            )
        })
    }

    pub fn burn(
        &self,
        outcome: Outcome,
        from: &Account<'info, TokenAccount>,
        owner: &Signer<'info>,
        amount: u64,
    ) -> Result<()> {
        token::burn(
            CpiContext::new(
                self.token_program.key(),
                Burn {
                    mint: self.mint(outcome).to_account_info(),
                    from: from.to_account_info(),
                    authority: owner.to_account_info(),
                },
            ),
            amount,
        )
    }

    /// Re-reads the vault balance and the three supplies after the CPIs and
    /// fails unless the vault covers what the market can still owe.
    pub fn require_solvent(&mut self) -> Result<()> {
        self.vault.reload()?;
        self.mint_miss.reload()?;
        self.mint_hold.reload()?;
        self.mint_fake.reload()?;
        require_solvent(
            &self.market.state,
            self.vault.amount,
            [self.mint_miss.supply, self.mint_hold.supply, self.mint_fake.supply],
            &self.market.p_close,
        )
    }
}

pub fn transfer<'info>(
    token_program: &Program<'info, Token>,
    from: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    authority: AccountInfo<'info>,
    amount: u64,
    signer_seeds: Option<&[&[&[u8]]]>,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let accounts = Transfer {
        from: from.to_account_info(),
        to: to.to_account_info(),
        authority,
    };
    let program = token_program.key();
    let ctx = match signer_seeds {
        Some(seeds) => CpiContext::new_with_signer(program, accounts, seeds),
        None => CpiContext::new(program, accounts),
    };
    token::transfer(ctx, amount)
}
