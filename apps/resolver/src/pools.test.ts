import { describe, expect, it } from "vitest";
import type { PoolRules } from "./filters";
import { groupPoolsByToken, pickReferencePool } from "./pools";
import { NOW, poolFacts, USDC } from "./test-support";

const rules: PoolRules = { minReserveUsd: 50_000, minVolumeH1Usd: 10_000, minPoolAgeSec: 7200 };

describe("groupPoolsByToken", () => {
  it("makes two pools of one base token one token, in first-seen order", () => {
    const groups = groupPoolsByToken([
      poolFacts({ address: "a1", baseToken: "A" }),
      poolFacts({ address: "b1", baseToken: "B" }),
      poolFacts({ address: "a2", baseToken: "A", quoteToken: USDC }),
    ]);
    expect(groups.map((g) => g.tokenAddress)).toEqual(["A", "B"]);
    expect(groups[0]?.pools.map((p) => p.address)).toEqual(["a1", "a2"]);
  });

  it("keeps different tokens with the same name apart", () => {
    const groups = groupPoolsByToken([
      poolFacts({ address: "p1", baseToken: "QI-one" }),
      poolFacts({ address: "p2", baseToken: "QI-two" }),
    ]);
    expect(groups).toHaveLength(2);
  });
});

describe("pickReferencePool", () => {
  it("takes the largest reserve among the token's own pools that pass the pool filters", () => {
    const pools = [
      poolFacts({ address: "small", reserveUsd: "60000" }),
      poolFacts({ address: "big", reserveUsd: "900000", quoteToken: USDC }),
      poolFacts({ address: "mid", reserveUsd: "120000" }),
    ];
    expect(pickReferencePool(pools, "token-1", rules, NOW)?.address).toBe("big");
  });

  it("ignores pools where the token is the quote side", () => {
    const pools = [
      poolFacts({
        address: "as-quote",
        baseToken: "other",
        quoteToken: "token-1",
        reserveUsd: "9000000",
      }),
      poolFacts({ address: "own", reserveUsd: "70000" }),
    ];
    expect(pickReferencePool(pools, "token-1", rules, NOW)?.address).toBe("own");
  });

  it("ignores a larger pool that fails a filter or sits on a bonding curve", () => {
    const pools = [
      poolFacts({ address: "young", reserveUsd: "900000", createdAtSec: NOW - 60 }),
      poolFacts({ address: "curve", reserveUsd: "800000", dex: "pump-fun" }),
      poolFacts({ address: "ok", reserveUsd: "70000" }),
    ];
    expect(pickReferencePool(pools, "token-1", rules, NOW)?.address).toBe("ok");
  });

  it("returns null when no pool qualifies", () => {
    expect(pickReferencePool([poolFacts({ reserveUsd: "10" })], "token-1", rules, NOW)).toBeNull();
  });

  it("compares reserves as decimals, not strings", () => {
    const pools = [
      poolFacts({ address: "nine", reserveUsd: "99999" }),
      poolFacts({ address: "ten", reserveUsd: "100000" }),
    ];
    expect(pickReferencePool(pools, "token-1", rules, NOW)?.address).toBe("ten");
  });
});
