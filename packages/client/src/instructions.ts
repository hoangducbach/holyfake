/**
 * Transaction instructions for the user flows the web offers. Each builder returns, in order:
 * a compute-unit limit sized for the flow, an optional priority fee, an idempotent "create
 * associated token account" for every token account the flow touches (a no-op when it exists), and
 * the program instruction(s). No RPC calls and no wallet code: pass any TransactionSigner.
 */

import type { Address, Instruction, TransactionSigner } from "@solana/kit";
import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction,
} from "@solana-program/compute-budget";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  getUserBuyInstruction,
  getUserMergeSetInstruction,
  getUserMintSetInstruction,
  getUserRedeemInstruction,
  getUserSellInstruction,
  HOLYFAKE_PROGRAM_ADDRESS,
} from "./generated";
import {
  configAddress,
  feeVaultAddress,
  type MarketAddresses,
  marketAddresses,
  type OutcomeIndex,
} from "./pda";

/**
 * Compute units each part of a transaction is given. docs/measurements/compute-units-2026-12-04.md
 * puts the worst buy or sell at 84,276 CU (classic SPL Token). On the local validator
 * (apps/resolver/src/dev/trade-demo.ts) whole transactions used at most 83,571 for a buy or sell,
 * 78,366 for a mint set that created 3 token accounts, 60,010 for a merge set and 135,410 for buy
 * Pumped, all inside these budgets.
 */
export const COMPUTE_UNITS = {
  buy: 90_000,
  sell: 90_000,
  mintSet: 70_000,
  mergeSet: 70_000,
  redeem: 60_000,
  /** One idempotent ATA creation, when it really creates the account. */
  createAta: 30_000,
} as const;

/** What every user flow needs. */
export interface UserFlowInput {
  /** The wallet: signs, pays fees and rent, owns every token account. */
  user: TransactionSigner;
  /** The Market account address. */
  market: Address;
  /** The test USDC mint (Config.usdc_mint). */
  usdcMint: Address;
  /** Defaults to the program id in the IDL. */
  programId?: Address;
  /** Priority fee in micro-lamports per compute unit. Omitted: no priority fee. */
  microLamportsPerCu?: bigint;
}

interface Context {
  programId: Address;
  user: TransactionSigner;
  config: Address;
  feeVault: Address;
  m: MarketAddresses;
  usdcAccount: Address;
  outcomeAccounts: [Address, Address, Address];
}

async function associatedAccount(owner: Address, mint: Address): Promise<Address> {
  const [found] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return found;
}

async function context(input: UserFlowInput): Promise<Context> {
  const programId = input.programId ?? HOLYFAKE_PROGRAM_ADDRESS;
  const owner = input.user.address;
  const [config, feeVault, m] = await Promise.all([
    configAddress(programId),
    feeVaultAddress(programId),
    marketAddresses(input.market, programId),
  ]);
  const [usdcAccount, miss, hold, fake] = await Promise.all([
    associatedAccount(owner, input.usdcMint),
    ...m.mints.map((mint) => associatedAccount(owner, mint)),
  ]);
  return {
    programId,
    user: input.user,
    config,
    feeVault,
    m,
    usdcAccount: usdcAccount as Address,
    outcomeAccounts: [miss as Address, hold as Address, fake as Address],
  };
}

/** A token account the flow touches: the user's associated account for `mint`. */
type Touched = { mint: Address; ata: Address };

const usdc = (input: UserFlowInput, ctx: Context): Touched => ({
  mint: input.usdcMint,
  ata: ctx.usdcAccount,
});
const outcomeAccount = (ctx: Context, i: OutcomeIndex): Touched => ({
  mint: ctx.m.mints[i],
  ata: ctx.outcomeAccounts[i],
});
const allOutcomes = (ctx: Context): Touched[] =>
  [0, 1, 2].map((i) => outcomeAccount(ctx, i as OutcomeIndex));

/** Budget, priority fee, idempotent creation of each touched account, then `program`. */
function assemble(
  input: UserFlowInput,
  ctx: Context,
  touched: readonly Touched[],
  programUnits: number,
  program: Instruction[],
): Instruction[] {
  const units = programUnits + touched.length * COMPUTE_UNITS.createAta;
  const out: Instruction[] = [getSetComputeUnitLimitInstruction({ units })];
  if (input.microLamportsPerCu !== undefined) {
    out.push(getSetComputeUnitPriceInstruction({ microLamports: input.microLamportsPerCu }));
  }
  for (const { mint, ata } of touched) {
    out.push(
      getCreateAssociatedTokenIdempotentInstruction({
        payer: ctx.user,
        ata,
        owner: ctx.user.address,
        mint,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
      }),
    );
  }
  return [...out, ...program];
}

function marketTokens(ctx: Context) {
  return {
    config: ctx.config,
    market: ctx.m.market,
    mintMiss: ctx.m.mints[0],
    mintHold: ctx.m.mints[1],
    mintFake: ctx.m.mints[2],
    vault: ctx.m.vault,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  };
}

function buy(ctx: Context, outcome: OutcomeIndex, amount: bigint, maxCost: bigint) {
  return getUserBuyInstruction(
    {
      user: ctx.user,
      ...marketTokens(ctx),
      feeVault: ctx.feeVault,
      userUsdc: ctx.usdcAccount,
      userOutcome: ctx.outcomeAccounts[outcome],
      outcome,
      amount,
      maxCost,
    },
    { programAddress: ctx.programId },
  );
}

/** Buy `amount` (micro-tokens) of one outcome, paying at most `maxCost` micro-USDC including fee. */
export async function buyInstructions(
  input: UserFlowInput & { outcome: OutcomeIndex; amount: bigint; maxCost: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(
    input,
    ctx,
    [usdc(input, ctx), outcomeAccount(ctx, input.outcome)],
    COMPUTE_UNITS.buy,
    [buy(ctx, input.outcome, input.amount, input.maxCost)],
  );
}

/**
 * "Pumped" (TOUCH): `amount` HOLD and `amount` FAKE in one transaction. Quote both with
 * `quoteBuyPumped`; each buy carries its own max_cost.
 */
export async function buyPumpedInstructions(
  input: UserFlowInput & { amount: bigint; maxCostHold: bigint; maxCostFake: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(
    input,
    ctx,
    [usdc(input, ctx), outcomeAccount(ctx, 1), outcomeAccount(ctx, 2)],
    2 * COMPUTE_UNITS.buy,
    [buy(ctx, 1, input.amount, input.maxCostHold), buy(ctx, 2, input.amount, input.maxCostFake)],
  );
}

/** Sell `amount` of one outcome, receiving at least `minReturn` micro-USDC after the fee. */
export async function sellInstructions(
  input: UserFlowInput & { outcome: OutcomeIndex; amount: bigint; minReturn: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(
    input,
    ctx,
    [usdc(input, ctx), outcomeAccount(ctx, input.outcome)],
    COMPUTE_UNITS.sell,
    [
      getUserSellInstruction(
        {
          user: ctx.user,
          ...marketTokens(ctx),
          feeVault: ctx.feeVault,
          userUsdc: ctx.usdcAccount,
          userOutcome: ctx.outcomeAccounts[input.outcome],
          outcome: input.outcome,
          amount: input.amount,
          minReturn: input.minReturn,
        },
        { programAddress: ctx.programId },
      ),
    ],
  );
}

function setAccounts(ctx: Context) {
  return {
    user: ctx.user,
    ...marketTokens(ctx),
    userUsdc: ctx.usdcAccount,
    userMiss: ctx.outcomeAccounts[0],
    userHold: ctx.outcomeAccounts[1],
    userFake: ctx.outcomeAccounts[2],
  };
}

/** Pay `amount` micro-USDC, receive `amount` of each outcome. No fee. */
export async function mintSetInstructions(
  input: UserFlowInput & { amount: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(input, ctx, [usdc(input, ctx), ...allOutcomes(ctx)], COMPUTE_UNITS.mintSet, [
    getUserMintSetInstruction(
      { ...setAccounts(ctx), amount: input.amount },
      { programAddress: ctx.programId },
    ),
  ]);
}

/** Burn `amount` of each outcome, receive `amount` micro-USDC. No fee. Only while the market is open. */
export async function mergeSetInstructions(
  input: UserFlowInput & { amount: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(input, ctx, [usdc(input, ctx), ...allOutcomes(ctx)], COMPUTE_UNITS.mergeSet, [
    getUserMergeSetInstruction(
      { ...setAccounts(ctx), amount: input.amount },
      { programAddress: ctx.programId },
    ),
  ]);
}

/**
 * Burn `amount` of one outcome in a finalized or voided market and receive its payout: 1 USDC
 * per winning token, 0 for a losing one, `p_close` per token when voided.
 */
export async function redeemInstructions(
  input: UserFlowInput & { outcome: OutcomeIndex; amount: bigint },
): Promise<Instruction[]> {
  const ctx = await context(input);
  return assemble(
    input,
    ctx,
    [usdc(input, ctx), outcomeAccount(ctx, input.outcome)],
    COMPUTE_UNITS.redeem,
    [
      getUserRedeemInstruction(
        {
          user: ctx.user,
          ...marketTokens(ctx),
          userUsdc: ctx.usdcAccount,
          userOutcome: ctx.outcomeAccounts[input.outcome],
          outcome: input.outcome,
          amount: input.amount,
        },
        { programAddress: ctx.programId },
      ),
    ],
  );
}
