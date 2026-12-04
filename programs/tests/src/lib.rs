//! Test harness: the real holyfake.so in LiteSVM, with the real SPL Token
//! program, and helpers that build each instruction from the Anchor client
//! types. Every helper returns the raw transaction result, so tests can assert
//! both success and the exact error.

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::solana_program::program_pack::Pack;
use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use anchor_spl::token::spl_token;
use holyfake::state::{Config, Market, CONFIG_SEED, FEE_VAULT_SEED, MARKET_SEED, MINT_SEED, VAULT_SEED};
use holyfake::{CreateMarketArgs, InitConfigArgs, Outcome};
use litesvm::types::TransactionResult;
use litesvm::LiteSVM;
use solana_account::Account;
use solana_clock::Clock;
use solana_keypair::Keypair;
use solana_signer::Signer;
use solana_transaction::Transaction;

pub use holyfake::error::HolyfakeError;

pub const T0: i64 = 1_800_000_000;
pub const USDC: u64 = 1_000_000;
/// Timeouts the tests configure: 1 day to void an unresolved market, 2 days for review.
pub const RESOLVE_TIMEOUT: i64 = 86_400;
pub const REVIEW_TIMEOUT: i64 = 172_800;

pub fn program_id() -> Pubkey {
    holyfake::ID
}

pub fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &holyfake::ID).0
}

/// Custom error code of a holyfake error, as the runtime reports it.
pub fn code(e: HolyfakeError) -> u32 {
    6000 + e as u32
}

/// Asserts that the transaction failed with `Custom(code)`.
#[track_caller]
pub fn expect_custom(r: &TransactionResult, code: u32) {
    match r {
        Ok(_) => panic!("expected Custom({code}), transaction succeeded"),
        Err(f) => {
            let s = format!("{:?}", f.err);
            assert!(s.contains(&format!("Custom({code})")), "expected Custom({code}), got {s}\n{:#?}", f.meta.logs);
        }
    }
}

#[track_caller]
pub fn expect_ok(r: &TransactionResult) -> u64 {
    match r {
        Ok(m) => m.compute_units_consumed,
        Err(f) => panic!("transaction failed: {:?}\n{:#?}", f.err, f.meta.logs),
    }
}

fn so_path() -> std::path::PathBuf {
    if let Ok(p) = std::env::var("HOLYFAKE_SO") {
        return p.into();
    }
    let target = std::env::var("CARGO_TARGET_DIR")
        .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../target").to_string());
    std::path::Path::new(&target).join("deploy/holyfake.so")
}

#[derive(Clone, Copy, Debug)]
pub struct MarketKeys {
    pub market: Pubkey,
    pub mints: [Pubkey; 3],
    pub vault: Pubkey,
}

pub struct User {
    pub kp: Keypair,
    pub usdc: Pubkey,
    /// Token accounts for the three outcome mints of one market.
    pub outcome: [Pubkey; 3],
}

impl User {
    pub fn key(&self) -> Pubkey {
        self.kp.pubkey()
    }
}

pub struct Env {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub resolver: Keypair,
    pub usdc_mint: Pubkey,
    pub treasury: Pubkey,
    pub config: Pubkey,
    pub fee_vault: Pubkey,
    pub program_data: Pubkey,
}

#[derive(Clone, Copy)]
pub struct ConfigParams {
    pub fee_bps: u16,
    pub challenge_period_sec: i64,
    pub max_trade_amount: u64,
    pub resolve_timeout_sec: i64,
    pub review_timeout_sec: i64,
}

impl Default for ConfigParams {
    fn default() -> Self {
        Self {
            fee_bps: 100,
            challenge_period_sec: 300,
            max_trade_amount: 1_000_000 * USDC,
            resolve_timeout_sec: RESOLVE_TIMEOUT,
            review_timeout_sec: REVIEW_TIMEOUT,
        }
    }
}

impl Env {
    /// Program loaded with `admin` as upgrade authority, clock at T0, USDC
    /// mint and a funded treasury owned by the resolver. Config not created.
    pub fn bare() -> Self {
        Self::bare_with(false)
    }

    /// `classic_spl_token`: run SPL Token 3.5.0 instead of p-token, which
    /// LiteSVM's mainnet feature set loads by default. Classic SPL Token costs
    /// more CU per CPI, so it gives the conservative compute numbers.
    pub fn bare_with(classic_spl_token: bool) -> Self {
        let mut svm = LiteSVM::new();
        if classic_spl_token {
            let mut features = LiteSVM::mainnet_feature_set();
            features.deactivate(&agave_feature_set::replace_spl_token_with_p_token::id());
            svm = svm.with_feature_set(features).with_default_programs();
        }
        let bytes = std::fs::read(so_path()).unwrap_or_else(|e| panic!("read {:?}: {e}", so_path()));
        svm.add_program(holyfake::ID, &bytes).unwrap();

        let admin = Keypair::new();
        let resolver = Keypair::new();
        svm.airdrop(&admin.pubkey(), 1_000_000_000_000).unwrap();
        svm.airdrop(&resolver.pubkey(), 1_000_000_000_000).unwrap();

        // LiteSVM deploys with no upgrade authority; name the admin, as a
        // real `solana program deploy` by the admin would.
        let loader = anchor_lang::solana_program::bpf_loader_upgradeable::ID;
        let program_data = Pubkey::find_program_address(&[holyfake::ID.as_ref()], &loader).0;
        let mut pd = svm.get_account(&program_data).unwrap();
        pd.data[12] = 1;
        pd.data[13..45].copy_from_slice(admin.pubkey().as_ref());
        svm.set_account(program_data, pd).unwrap();

        let mut env = Self {
            svm,
            admin,
            resolver,
            usdc_mint: Pubkey::new_unique(),
            treasury: Pubkey::default(),
            config: pda(&[CONFIG_SEED]),
            fee_vault: pda(&[FEE_VAULT_SEED]),
            program_data,
        };
        env.warp(T0);
        env.put_mint(env.usdc_mint, 6);
        let resolver_key = env.resolver.pubkey();
        env.treasury = env.token_account(env.usdc_mint, resolver_key, 1_000_000_000 * USDC);
        env
    }

    pub fn new(params: ConfigParams) -> Self {
        Self::new_with(params, false)
    }

    pub fn new_with(params: ConfigParams, classic_spl_token: bool) -> Self {
        let mut env = Self::bare_with(classic_spl_token);
        let admin = env.admin.insecure_clone();
        let r = env.init_config(&admin, params);
        expect_ok(&r);
        env
    }

    // ---- state helpers -------------------------------------------------

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn warp(&mut self, unix_timestamp: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = unix_timestamp;
        c.slot += 1;
        self.svm.set_sysvar(&c);
    }

    fn rent(&self, len: usize) -> u64 {
        self.svm.minimum_balance_for_rent_exemption(len)
    }

    pub fn put_mint(&mut self, address: Pubkey, decimals: u8) {
        let mut m = spl_token::state::Mint::default();
        m.decimals = decimals;
        m.is_initialized = true;
        let mut data = vec![0u8; spl_token::state::Mint::LEN];
        spl_token::state::Mint::pack(m, &mut data).unwrap();
        let lamports = self.rent(data.len());
        self.svm
            .set_account(address, Account { lamports, data, owner: spl_token::ID, executable: false, rent_epoch: 0 })
            .unwrap();
    }

    /// A token account at a fresh address, written directly into the ledger.
    pub fn token_account(&mut self, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
        let address = Pubkey::new_unique();
        let mut a = spl_token::state::Account::default();
        a.mint = mint;
        a.owner = owner;
        a.amount = amount;
        a.state = spl_token::state::AccountState::Initialized;
        let mut data = vec![0u8; spl_token::state::Account::LEN];
        spl_token::state::Account::pack(a, &mut data).unwrap();
        let lamports = self.rent(data.len());
        self.svm
            .set_account(address, Account { lamports, data, owner: spl_token::ID, executable: false, rent_epoch: 0 })
            .unwrap();
        address
    }

    pub fn balance(&self, token_account: &Pubkey) -> u64 {
        let acc = self.svm.get_account(token_account).unwrap();
        spl_token::state::Account::unpack(&acc.data).unwrap().amount
    }

    pub fn supply(&self, mint: &Pubkey) -> u64 {
        let acc = self.svm.get_account(mint).unwrap();
        spl_token::state::Mint::unpack(&acc.data).unwrap().supply
    }

    pub fn supplies(&self, mk: &MarketKeys) -> [u64; 3] {
        mk.mints.map(|m| self.supply(&m))
    }

    pub fn market(&self, mk: &MarketKeys) -> Market {
        let acc = self.svm.get_account(&mk.market).unwrap();
        Market::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    pub fn config_account(&self) -> Config {
        let acc = self.svm.get_account(&self.config).unwrap();
        Config::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    /// A funded user with token accounts for the market's three outcome mints.
    pub fn user(&mut self, mk: &MarketKeys, usdc: u64) -> User {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), 100_000_000_000).unwrap();
        let usdc_account = self.token_account(self.usdc_mint, kp.pubkey(), usdc);
        let outcome = mk.mints.map(|m| self.token_account(m, kp.pubkey(), 0));
        User { kp, usdc: usdc_account, outcome }
    }

    // ---- transactions ----------------------------------------------------

    pub fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> TransactionResult {
        let payer = signers[0].pubkey();
        let tx = Transaction::new_signed_with_payer(&[ix], Some(&payer), signers, self.svm.latest_blockhash());
        let r = self.svm.send_transaction(tx);
        // A fresh blockhash per transaction, so two identical calls are two transactions.
        self.svm.expire_blockhash();
        r
    }

    pub fn init_config(&mut self, admin: &Keypair, p: ConfigParams) -> TransactionResult {
        let resolver = self.resolver.pubkey();
        self.init_config_with(admin, resolver, self.treasury, p)
    }

    pub fn init_config_with(
        &mut self,
        admin: &Keypair,
        resolver: Pubkey,
        treasury: Pubkey,
        p: ConfigParams,
    ) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::AdminInitConfig {
                admin: admin.pubkey(),
                config: self.config,
                fee_vault: self.fee_vault,
                usdc_mint: self.usdc_mint,
                treasury,
                program: holyfake::ID,
                program_data: self.program_data,
                token_program: spl_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
            data: holyfake::instruction::AdminInitConfig {
                args: InitConfigArgs {
                    resolver,
                    fee_bps: p.fee_bps,
                    challenge_period_sec: p.challenge_period_sec,
                    max_trade_amount: p.max_trade_amount,
                    resolve_timeout_sec: p.resolve_timeout_sec,
                    review_timeout_sec: p.review_timeout_sec,
                },
            }
            .data(),
        };
        self.send(ix, &[admin])
    }

    pub fn market_keys(token_mint: &Pubkey, open_ts: i64, k_bps: u16, duration_sec: u32) -> MarketKeys {
        let market = pda(&[
            MARKET_SEED,
            token_mint.as_ref(),
            &open_ts.to_le_bytes(),
            &k_bps.to_le_bytes(),
            &duration_sec.to_le_bytes(),
        ]);
        MarketKeys {
            market,
            mints: [0u8, 1, 2].map(|i| pda(&[MINT_SEED, market.as_ref(), &[i]])),
            vault: pda(&[VAULT_SEED, market.as_ref()]),
        }
    }

    pub fn default_market_args(&self, b: u64) -> CreateMarketArgs {
        CreateMarketArgs {
            token_mint: Pubkey::new_unique(),
            reference_pool: Pubkey::new_unique(),
            open_ts: self.now(),
            k_bps: 2_500,
            duration_sec: 3_600,
            p0: 1_000_000_000_000_000_000,
            k: 1_250_000_000_000_000_000,
            b,
            open_proof_hash: [7; 32],
        }
    }

    pub fn create_market_ix(&self, signer: &Pubkey, args: &CreateMarketArgs) -> (Instruction, MarketKeys) {
        let mk = Self::market_keys(&args.token_mint, args.open_ts, args.k_bps, args.duration_sec);
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::ResolverCreateMarket {
                resolver: *signer,
                config: self.config,
                market: mk.market,
                mint_miss: mk.mints[0],
                mint_hold: mk.mints[1],
                mint_fake: mk.mints[2],
                vault: mk.vault,
                usdc_mint: self.usdc_mint,
                treasury: self.treasury,
                token_program: spl_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
            data: holyfake::instruction::ResolverCreateMarket { args: args.clone() }.data(),
        };
        (ix, mk)
    }

    /// Creates a market opening now with liquidity `b`; panics on failure.
    pub fn create_market(&mut self, b: u64) -> MarketKeys {
        let args = self.default_market_args(b);
        let resolver = self.resolver.insecure_clone();
        let (ix, mk) = self.create_market_ix(&resolver.pubkey(), &args);
        expect_ok(&self.send(ix, &[&resolver]));
        mk
    }

    fn market_tokens(mk: &MarketKeys) -> holyfake::accounts::MarketTokens {
        holyfake::accounts::MarketTokens {
            market: mk.market,
            mint_miss: mk.mints[0],
            mint_hold: mk.mints[1],
            mint_fake: mk.mints[2],
            vault: mk.vault,
            token_program: spl_token::ID,
        }
    }

    pub fn trade_ix(&self, mk: &MarketKeys, user: &User, outcome: Outcome, data: Vec<u8>) -> Instruction {
        Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::UserTrade {
                user: user.key(),
                config: self.config,
                market: Self::market_tokens(mk),
                fee_vault: self.fee_vault,
                user_usdc: user.usdc,
                user_outcome: user.outcome[outcome as usize],
            }
            .to_account_metas(None),
            data,
        }
    }

    pub fn buy(&mut self, mk: &MarketKeys, user: &User, outcome: Outcome, amount: u64, max_cost: u64) -> TransactionResult {
        let data = holyfake::instruction::UserBuy { outcome, amount, max_cost }.data();
        let ix = self.trade_ix(mk, user, outcome, data);
        self.send(ix, &[&user.kp])
    }

    pub fn sell(&mut self, mk: &MarketKeys, user: &User, outcome: Outcome, amount: u64, min_return: u64) -> TransactionResult {
        let data = holyfake::instruction::UserSell { outcome, amount, min_return }.data();
        let ix = self.trade_ix(mk, user, outcome, data);
        self.send(ix, &[&user.kp])
    }

    fn set_ix(&self, mk: &MarketKeys, user: &User, data: Vec<u8>) -> Instruction {
        Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::UserSet {
                user: user.key(),
                config: self.config,
                market: Self::market_tokens(mk),
                user_usdc: user.usdc,
                user_miss: user.outcome[0],
                user_hold: user.outcome[1],
                user_fake: user.outcome[2],
            }
            .to_account_metas(None),
            data,
        }
    }

    pub fn mint_set(&mut self, mk: &MarketKeys, user: &User, amount: u64) -> TransactionResult {
        let ix = self.set_ix(mk, user, holyfake::instruction::UserMintSet { amount }.data());
        self.send(ix, &[&user.kp])
    }

    pub fn merge_set(&mut self, mk: &MarketKeys, user: &User, amount: u64) -> TransactionResult {
        let ix = self.set_ix(mk, user, holyfake::instruction::UserMergeSet { amount }.data());
        self.send(ix, &[&user.kp])
    }

    fn resolver_ix(&self, signer: &Pubkey, mk: &MarketKeys, data: Vec<u8>) -> Instruction {
        Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::ResolverAction { resolver: *signer, config: self.config, market: mk.market }
                .to_account_metas(None),
            data,
        }
    }

    fn admin_ix(&self, signer: &Pubkey, mk: &MarketKeys, data: Vec<u8>) -> Instruction {
        Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::AdminAction { admin: *signer, config: self.config, market: mk.market }
                .to_account_metas(None),
            data,
        }
    }

    pub fn propose_as(&mut self, signer: &Keypair, mk: &MarketKeys, outcome: Outcome) -> TransactionResult {
        let data = holyfake::instruction::ResolverProposeOutcome {
            outcome,
            settle_price: 1_300_000_000_000_000_000,
            settle_proof_hash: [9; 32],
        }
        .data();
        let ix = self.resolver_ix(&signer.pubkey(), mk, data);
        self.send(ix, &[signer])
    }

    pub fn propose(&mut self, mk: &MarketKeys, outcome: Outcome) -> TransactionResult {
        let resolver = self.resolver.insecure_clone();
        self.propose_as(&resolver, mk, outcome)
    }

    pub fn flag_review_as(&mut self, signer: &Keypair, mk: &MarketKeys) -> TransactionResult {
        let ix = self.resolver_ix(&signer.pubkey(), mk, holyfake::instruction::ResolverFlagReview {}.data());
        self.send(ix, &[signer])
    }

    pub fn flag_review(&mut self, mk: &MarketKeys) -> TransactionResult {
        let resolver = self.resolver.insecure_clone();
        self.flag_review_as(&resolver, mk)
    }

    pub fn override_as(&mut self, signer: &Keypair, mk: &MarketKeys, outcome: Outcome) -> TransactionResult {
        let data = holyfake::instruction::AdminOverrideOutcome {
            outcome,
            settle_price: 1_100_000_000_000_000_000,
            settle_proof_hash: [8; 32],
        }
        .data();
        let ix = self.admin_ix(&signer.pubkey(), mk, data);
        self.send(ix, &[signer])
    }

    pub fn void_as(&mut self, signer: &Keypair, mk: &MarketKeys) -> TransactionResult {
        let ix = self.admin_ix(&signer.pubkey(), mk, holyfake::instruction::AdminVoidMarket {}.data());
        self.send(ix, &[signer])
    }

    pub fn void(&mut self, mk: &MarketKeys) -> TransactionResult {
        let admin = self.admin.insecure_clone();
        self.void_as(&admin, mk)
    }

    /// Anyone may call it; `payer` signs only as fee payer.
    pub fn public_void(&mut self, payer: &Keypair, mk: &MarketKeys) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::PublicVoid { config: self.config, market: mk.market }
                .to_account_metas(None),
            data: holyfake::instruction::PublicVoidMarket {}.data(),
        };
        self.send(ix, &[payer])
    }

    pub fn withdraw_fees_as(&mut self, signer: &Keypair) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::AdminWithdrawFees {
                admin: signer.pubkey(),
                config: self.config,
                fee_vault: self.fee_vault,
                treasury: self.treasury,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
            data: holyfake::instruction::AdminWithdrawFees {}.data(),
        };
        self.send(ix, &[signer])
    }

    pub fn sweep_as(&mut self, signer: &Keypair, mk: &MarketKeys) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::AdminSweepMarket {
                admin: signer.pubkey(),
                config: self.config,
                market: Self::market_tokens(mk),
                treasury: self.treasury,
            }
            .to_account_metas(None),
            data: holyfake::instruction::AdminSweepMarket {}.data(),
        };
        self.send(ix, &[signer])
    }

    /// What the solvency check says the market still owes, from the ledger.
    pub fn liability(&self, mk: &MarketKeys) -> u64 {
        let m = self.market(mk);
        holyfake::solvency::liability(&m.state, self.supplies(mk), &m.p_close).unwrap()
    }

    /// Anyone may finalize; `payer` signs only as fee payer.
    pub fn finalize(&mut self, payer: &Keypair, mk: &MarketKeys) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::PublicFinalize { market: mk.market }.to_account_metas(None),
            data: holyfake::instruction::PublicFinalizeMarket {}.data(),
        };
        self.send(ix, &[payer])
    }

    pub fn redeem(&mut self, mk: &MarketKeys, user: &User, outcome: Outcome, amount: u64) -> TransactionResult {
        let ix = Instruction {
            program_id: holyfake::ID,
            accounts: holyfake::accounts::UserRedeem {
                user: user.key(),
                config: self.config,
                market: Self::market_tokens(mk),
                user_usdc: user.usdc,
                user_outcome: user.outcome[outcome as usize],
            }
            .to_account_metas(None),
            data: holyfake::instruction::UserRedeem { outcome, amount }.data(),
        };
        self.send(ix, &[&user.kp])
    }

    /// The spec's solvency invariant, from the ledger alone: vault ≥ max supply.
    #[track_caller]
    pub fn assert_vault_covers_max_supply(&self, mk: &MarketKeys) {
        let vault = self.balance(&mk.vault);
        let max = *self.supplies(mk).iter().max().unwrap();
        assert!(vault >= max, "vault {vault} < max supply {max}");
    }

    /// Σ pᵢ of the on-chain q is within 1e-6 of 1.
    #[track_caller]
    pub fn assert_prices_sum_to_one(&self, mk: &MarketKeys) {
        let m = self.market(mk);
        let p = holyfake::lmsr::prices(&m.q, m.b).unwrap();
        let sum: u128 = p.iter().sum();
        let one = holyfake::lmsr::ONE;
        assert!(sum <= one && one - sum < one / 1_000_000, "prices sum {sum} vs {one}");
    }
}

pub const OUTCOMES: [Outcome; 3] = Outcome::ALL;

/// Deterministic splitmix64, so a failing seed reproduces.
pub struct Rng(pub u64);

impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    pub fn range(&mut self, lo: u64, hi: u64) -> u64 {
        lo + self.next() % (hi - lo + 1)
    }
    /// Log-uniform in [1, 2^bits].
    pub fn log(&mut self, bits: u32) -> u64 {
        let k = self.range(0, bits as u64) as u32;
        self.range(1u64 << k.saturating_sub(1), 1u64 << k)
    }
}
