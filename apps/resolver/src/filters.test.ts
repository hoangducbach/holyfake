import { describe, expect, it } from "vitest";
import { checkPool, checkSafety, type PoolRules } from "./filters";
import { mapSafety } from "./safety";
import { NOW, poolFacts, SOL, USDC } from "./test-support";

const rules: PoolRules = { minReserveUsd: 50_000, minVolumeH1Usd: 10_000, minPoolAgeSec: 7200 };
const good = { mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown" };

describe("filter 1: quote token is SOL or USDC", () => {
  it("passes SOL and USDC", () => {
    expect(checkPool(poolFacts({ quoteToken: SOL }), rules, NOW)).toEqual({ pass: true });
    expect(checkPool(poolFacts({ quoteToken: USDC }), rules, NOW)).toEqual({ pass: true });
  });
  it("fails any other quote token", () => {
    expect(checkPool(poolFacts({ quoteToken: "SomeOtherMint" }), rules, NOW)).toEqual({
      pass: false,
      filter: "quote_token",
      reason: "failed",
    });
  });
});

describe("filter 2: reserve_in_usd >= 50,000", () => {
  it("passes at exactly the threshold", () => {
    expect(checkPool(poolFacts({ reserveUsd: "50000" }), rules, NOW)).toEqual({ pass: true });
  });
  it("fails just under it (AC12)", () => {
    expect(checkPool(poolFacts({ reserveUsd: "49999.99" }), rules, NOW)).toEqual({
      pass: false,
      filter: "reserve",
      reason: "failed",
    });
  });
  it("fails as absent when the field is missing", () => {
    expect(checkPool(poolFacts({ reserveUsd: null }), rules, NOW)).toEqual({
      pass: false,
      filter: "reserve",
      reason: "absent",
    });
  });
});

describe("filter 3: volume_usd.h1 >= 10,000", () => {
  it("passes at exactly the threshold", () => {
    expect(checkPool(poolFacts({ volumeH1Usd: "10000" }), rules, NOW)).toEqual({ pass: true });
  });
  it("fails under it", () => {
    expect(checkPool(poolFacts({ volumeH1Usd: "9999.9" }), rules, NOW)).toEqual({
      pass: false,
      filter: "volume",
      reason: "failed",
    });
  });
  it("fails as absent when the field is missing", () => {
    expect(checkPool(poolFacts({ volumeH1Usd: null }), rules, NOW)).toEqual({
      pass: false,
      filter: "volume",
      reason: "absent",
    });
  });
});

describe("filter 4: pool at least 2 hours old", () => {
  it("passes at exactly 2 hours", () => {
    expect(checkPool(poolFacts({ createdAtSec: NOW - 7200 }), rules, NOW)).toEqual({ pass: true });
  });
  it("fails one second younger", () => {
    expect(checkPool(poolFacts({ createdAtSec: NOW - 7199 }), rules, NOW)).toEqual({
      pass: false,
      filter: "pool_age",
      reason: "failed",
    });
  });
  it("fails as absent when the creation time is missing", () => {
    expect(checkPool(poolFacts({ createdAtSec: null }), rules, NOW)).toEqual({
      pass: false,
      filter: "pool_age",
      reason: "absent",
    });
  });
});

describe("filter 5: pool has left its bonding curve", () => {
  it("passes a graduated launchpad token and a token that never had a launchpad", () => {
    const graduated = mapSafety({ ...good, launchpad_details: { completed: true } });
    expect(checkSafety(poolFacts(), graduated)).toEqual({ pass: true });
    expect(checkSafety(poolFacts(), mapSafety(good))).toEqual({ pass: true });
  });
  it("fails a token still on its curve", () => {
    const onCurve = mapSafety({ ...good, launchpad_details: { completed: false } });
    expect(checkSafety(poolFacts(), onCurve)).toEqual({
      pass: false,
      filter: "graduated",
      reason: "failed",
    });
  });
  it("fails a pool that lives on a bonding-curve dex", () => {
    expect(checkSafety(poolFacts({ dex: "pump-fun" }), mapSafety(good))).toEqual({
      pass: false,
      filter: "graduated",
      reason: "failed",
    });
    expect(checkSafety(poolFacts({ dex: "meteora-dbc" }), mapSafety(good))).toMatchObject({
      pass: false,
      filter: "graduated",
    });
  });
});

describe("filter 6: no mint authority and no freeze authority", () => {
  it("fails when either authority is live", () => {
    const mint = mapSafety({ ...good, mint_authority: "yes" });
    const freeze = mapSafety({ ...good, freeze_authority: "yes" });
    const expected = { pass: false, filter: "authorities", reason: "failed" };
    expect(checkSafety(poolFacts(), mint)).toEqual(expected);
    expect(checkSafety(poolFacts(), freeze)).toEqual(expected);
  });
  it("fails as absent when either authority field is null", () => {
    const expected = { pass: false, filter: "authorities", reason: "absent" };
    expect(checkSafety(poolFacts(), mapSafety({ ...good, mint_authority: null }))).toEqual(
      expected,
    );
    expect(checkSafety(poolFacts(), mapSafety({ ...good, freeze_authority: null }))).toEqual(
      expected,
    );
  });
});

describe("filter 7: not flagged as honeypot", () => {
  it("fails a flagged token", () => {
    expect(checkSafety(poolFacts(), mapSafety({ ...good, is_honeypot: true }))).toEqual({
      pass: false,
      filter: "honeypot",
      reason: "failed",
    });
  });
  it("passes clean and 'unknown' (CoinGecko's value for tokens it has not flagged)", () => {
    expect(checkSafety(poolFacts(), mapSafety({ ...good, is_honeypot: false }))).toEqual({
      pass: true,
    });
    expect(checkSafety(poolFacts(), mapSafety(good))).toEqual({ pass: true });
  });
  it("fails as absent when the field is missing", () => {
    const raw = { mint_authority: "no", freeze_authority: "no" } as never;
    expect(checkSafety(poolFacts(), mapSafety(raw))).toEqual({
      pass: false,
      filter: "honeypot",
      reason: "absent",
    });
  });
});

describe("filter order", () => {
  it("reports the first failing filter", () => {
    const bad = poolFacts({ quoteToken: "x", reserveUsd: "1" });
    expect(checkPool(bad, rules, NOW)).toMatchObject({ filter: "quote_token" });
  });
});
