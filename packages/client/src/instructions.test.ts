import { type Address, address, createNoopSigner, type Instruction } from "@solana/kit";
import {
  COMPUTE_BUDGET_PROGRAM_ADDRESS,
  parseSetComputeUnitLimitInstruction,
  parseSetComputeUnitPriceInstruction,
} from "@solana-program/compute-budget";
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { describe, expect, it } from "vitest";
import {
  HOLYFAKE_PROGRAM_ADDRESS,
  parseUserBuyInstruction,
  parseUserMergeSetInstruction,
  parseUserMintSetInstruction,
  parseUserRedeemInstruction,
  parseUserSellInstruction,
} from "./generated";
import {
  buyInstructions,
  buyPumpedInstructions,
  COMPUTE_UNITS,
  mergeSetInstructions,
  mintSetInstructions,
  redeemInstructions,
  sellInstructions,
} from "./instructions";
import { configAddress, feeVaultAddress, marketAddresses } from "./pda";

const USER = createNoopSigner(address("5b4AdtMtSYD9p54ToaBHSJw929Jxn2s7rmgQbEBr5iET"));
const MARKET = address("Cn21ugWevQtihRJZU3K6u9TRbW5JjQGgZiJTLU2tYeJk");
const USDC = address("So11111111111111111111111111111111111111112");
const base = { user: USER, market: MARKET, usdcMint: USDC };

type Parsed = Instruction & { data: Uint8Array; accounts: { address: Address }[] };
const asParsed = (ix: Instruction | undefined) => ix as Parsed;

const ata = async (mint: Address) =>
  (
    await findAssociatedTokenPda({ owner: USER.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  )[0];

function byProgram(ixs: Instruction[], program: Address) {
  return ixs.filter((ix) => ix.programAddress === program);
}

/** Compute unit limit, and the mints whose ATAs the transaction creates if missing. */
async function shape(ixs: Instruction[]) {
  const budget = byProgram(ixs, COMPUTE_BUDGET_PROGRAM_ADDRESS);
  const limit = parseSetComputeUnitLimitInstruction(asParsed(budget[0])).data.units;
  const created = byProgram(ixs, ASSOCIATED_TOKEN_PROGRAM_ADDRESS).map(
    (ix) => (ix.accounts ?? [])[3]?.address,
  );
  return { first: ixs[0]?.programAddress, limit, created };
}

describe("user instruction builders", () => {
  it("buy: compute budget, both token accounts created if missing, then user_buy", async () => {
    const m = await marketAddresses(MARKET);
    const ixs = await buyInstructions({
      ...base,
      outcome: 1,
      amount: 5_000_000n,
      maxCost: 2_000_000n,
    });
    const s = await shape(ixs);
    expect(s.first).toBe(COMPUTE_BUDGET_PROGRAM_ADDRESS);
    expect(s.created).toEqual([USDC, m.mints[1]]);
    expect(s.limit).toBe(COMPUTE_UNITS.buy + 2 * COMPUTE_UNITS.createAta);

    const [buy] = byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS);
    const parsed = parseUserBuyInstruction(asParsed(buy));
    expect(parsed.data).toMatchObject({ outcome: 1, amount: 5_000_000n, maxCost: 2_000_000n });
    expect(parsed.accounts.user.address).toBe(USER.address);
    expect(parsed.accounts.config.address).toBe(await configAddress());
    expect(parsed.accounts.market.address).toBe(MARKET);
    expect(parsed.accounts.vault.address).toBe(m.vault);
    expect(parsed.accounts.feeVault.address).toBe(await feeVaultAddress());
    expect(parsed.accounts.userUsdc.address).toBe(await ata(USDC));
    expect(parsed.accounts.userOutcome.address).toBe(await ata(m.mints[1]));
    expect(byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS)).toHaveLength(1);
  });

  it("sell: user_sell with min_return into the outcome's account", async () => {
    const m = await marketAddresses(MARKET);
    const ixs = await sellInstructions({
      ...base,
      outcome: 2,
      amount: 1_000_000n,
      minReturn: 300_000n,
    });
    const [sell] = byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS);
    const parsed = parseUserSellInstruction(asParsed(sell));
    expect(parsed.data).toMatchObject({ outcome: 2, amount: 1_000_000n, minReturn: 300_000n });
    expect(parsed.accounts.userOutcome.address).toBe(await ata(m.mints[2]));
    expect((await shape(ixs)).limit).toBe(COMPUTE_UNITS.sell + 2 * COMPUTE_UNITS.createAta);
  });

  it("mint set and merge set touch all three outcome accounts", async () => {
    const m = await marketAddresses(MARKET);
    for (const [build, parse, cu] of [
      [mintSetInstructions, parseUserMintSetInstruction, COMPUTE_UNITS.mintSet],
      [mergeSetInstructions, parseUserMergeSetInstruction, COMPUTE_UNITS.mergeSet],
    ] as const) {
      const ixs = await build({ ...base, amount: 3_000_000n });
      const s = await shape(ixs);
      expect(s.created).toEqual([USDC, ...m.mints]);
      expect(s.limit).toBe(cu + 4 * COMPUTE_UNITS.createAta);
      const parsed = parse(asParsed(byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS)[0]));
      expect(parsed.data.amount).toBe(3_000_000n);
      expect([
        parsed.accounts.userMiss.address,
        parsed.accounts.userHold.address,
        parsed.accounts.userFake.address,
      ]).toEqual(await Promise.all(m.mints.map(ata)));
    }
  });

  it("redeem: user_redeem for one outcome", async () => {
    const ixs = await redeemInstructions({ ...base, outcome: 0, amount: 7n });
    const parsed = parseUserRedeemInstruction(
      asParsed(byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS)[0]),
    );
    expect(parsed.data).toMatchObject({ outcome: 0, amount: 7n });
    expect((await shape(ixs)).limit).toBe(COMPUTE_UNITS.redeem + 2 * COMPUTE_UNITS.createAta);
  });

  it("buy Pumped: a HOLD buy and a FAKE buy in one transaction, each with its own max_cost", async () => {
    const m = await marketAddresses(MARKET);
    const ixs = await buyPumpedInstructions({
      ...base,
      amount: 2_000_000n,
      maxCostHold: 900_000n,
      maxCostFake: 950_000n,
    });
    const buys = byProgram(ixs, HOLYFAKE_PROGRAM_ADDRESS).map((ix) =>
      parseUserBuyInstruction(asParsed(ix)),
    );
    expect(buys.map((b) => [b.data.outcome, b.data.amount, b.data.maxCost])).toEqual([
      [1, 2_000_000n, 900_000n],
      [2, 2_000_000n, 950_000n],
    ]);
    const s = await shape(ixs);
    expect(s.created).toEqual([USDC, m.mints[1], m.mints[2]]);
    expect(s.limit).toBe(2 * COMPUTE_UNITS.buy + 3 * COMPUTE_UNITS.createAta);
  });

  it("adds a priority fee only when asked", async () => {
    const without = await buyInstructions({ ...base, outcome: 0, amount: 1n, maxCost: 1n });
    expect(byProgram(without, COMPUTE_BUDGET_PROGRAM_ADDRESS)).toHaveLength(1);
    const withFee = await buyInstructions({
      ...base,
      outcome: 0,
      amount: 1n,
      maxCost: 1n,
      microLamportsPerCu: 5_000n,
    });
    const budget = byProgram(withFee, COMPUTE_BUDGET_PROGRAM_ADDRESS);
    expect(budget).toHaveLength(2);
    expect(parseSetComputeUnitPriceInstruction(asParsed(budget[1])).data.microLamports).toBe(
      5_000n,
    );
  });

  it("uses another program id when given one", async () => {
    const programId = address("BWnNNADi8ZnoeGeNpSvSw89CPmtmfFxabk6SjqEt3sAw");
    const ixs = await buyInstructions({ ...base, programId, outcome: 0, amount: 1n, maxCost: 1n });
    const [buy] = byProgram(ixs, programId);
    expect(buy).toBeDefined();
    const config = (buy?.accounts ?? [])[1]?.address;
    expect(config).toBe(await configAddress(programId));
  });
});
