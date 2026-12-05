import { describe, expect, it } from "vitest";
import type { Market, Outcome } from "@/data/types";
import type { PositionStatus } from "./positions";
import {
  cashtag,
  closingOdds,
  displaySymbol,
  finalOutcome,
  fitFontSize,
  MAX_SHARE_MICRO,
  parseShareAmount,
  shareDraft,
  shareImagePath,
  shareMarketPath,
  shareOfPosition,
  siteOrigin,
  xIntentUrl,
} from "./share-card";

const NOW = 1_800_000_000;

function market(patch: Partial<Record<string, unknown>> = {}): Market {
  return {
    id: "ca20a2c3-082d-45a5-9d8a-d39dc6e2636d",
    token: { symbol: "QEPE", name: "Quantum Pepe", address: "9D45aLoVt6eV", imageUrl: null },
    kBps: 5000,
    durationSec: 14_400,
    prices: { miss: "0.3", hold: "0.2", fake: "0.5" },
    chain: {
      address: "a",
      programId: "p",
      usdcMint: "u",
      mints: { miss: "m", hold: "h", fake: "f" },
    },
    state: "finalized",
    settlement: {
      outcome: "fake",
      settlePrice: "1",
      proposedAt: 1,
      claimsOpenTs: NOW - 10,
      proof: null,
    },
    ...patch,
  } as unknown as Market;
}

describe("parseShareAmount", () => {
  it("takes no amount, or a plain positive micro-USDC integer", () => {
    expect(parseShareAmount(null)).toEqual({ amount: null });
    expect(parseShareAmount("12500000")).toEqual({ amount: 12_500_000n });
    expect(parseShareAmount("1")).toEqual({ amount: 1n });
  });

  it("refuses everything else", () => {
    for (const raw of ["", "0", "007", "-5", "1.5", "1e6", "abc", " 5", "5 ", "0x10", "١٢٣"]) {
      expect(parseShareAmount(raw), raw).toBeNull();
    }
  });

  it("is bounded at one million USDC", () => {
    expect(parseShareAmount(MAX_SHARE_MICRO.toString())).toEqual({ amount: MAX_SHARE_MICRO });
    expect(parseShareAmount((MAX_SHARE_MICRO + 1n).toString())).toBeNull();
    expect(parseShareAmount("9".repeat(40))).toBeNull();
  });
});

describe("share paths", () => {
  it("carry the amount as the only parameter, or none", () => {
    const id = "ca20a2c3-082d-45a5-9d8a-d39dc6e2636d";
    expect(shareImagePath(id, null)).toBe(`/app/markets/${id}/share-card`);
    expect(shareImagePath(id, 12_500_000n)).toBe(`/app/markets/${id}/share-card?w=12500000`);
    expect(shareMarketPath(id, 12_500_000n)).toBe(`/app/markets/${id}?w=12500000`);
    expect(shareMarketPath(id, null)).toBe(`/app/markets/${id}`);
  });
});

describe("finalOutcome", () => {
  it("is the result of a finalized market", () => {
    expect(finalOutcome(market(), NOW)).toBe("fake");
  });

  it("is the result of a proposed market once its challenge period is over", () => {
    const proposed = (claimsOpenTs: number) =>
      market({ state: "proposed", settlement: { outcome: "hold", claimsOpenTs } });
    expect(finalOutcome(proposed(NOW - 1), NOW)).toBe("hold");
    expect(finalOutcome(proposed(NOW + 1), NOW)).toBeNull();
  });

  it("is null for every state without a final result", () => {
    for (const state of ["open", "closed", "under_review", "voided"]) {
      expect(finalOutcome(market({ state }), NOW), state).toBeNull();
    }
  });
});

describe("closingOdds", () => {
  it("is the winning outcome's price when the prices come from the chain", () => {
    expect(closingOdds(market(), "fake")).toBe("0.5");
    expect(closingOdds(market(), "miss")).toBe("0.3");
  });

  it("is null when there is no on-chain account, because the API then sends placeholders", () => {
    expect(closingOdds(market({ chain: null }), "fake")).toBeNull();
  });
});

describe("displaySymbol", () => {
  it("keeps a short symbol", () => {
    expect(displaySymbol("QEPE", "9D45aLoVt6eV")).toBe("QEPE");
  });

  it("cuts a long symbol to 12 characters with an ellipsis", () => {
    expect(displaySymbol("ABCDEFGHIJKLMNOP", "x")).toBe("ABCDEFGHIJK…");
    expect(displaySymbol("ABCDEFGHIJKL", "x")).toBe("ABCDEFGHIJKL");
  });

  it("drops what the card font cannot draw and falls back to the address", () => {
    expect(displaySymbol("PEPE🐸", "x")).toBe("PEPE");
    expect(displaySymbol("狗狗币", "9D45aLoVt6eVoRq7119k")).toBe("9D45…119k");
    expect(displaySymbol("", "9D45aLoVt6eVoRq7119k")).toBe("9D45…119k");
  });

  it("collapses whitespace and control characters", () => {
    expect(displaySymbol("  A \n\t B  ", "x")).toBe("A B");
  });
});

describe("fitFontSize", () => {
  it("keeps the base size while the text fits", () => {
    expect(fitFontSize("5.00 USDC", { max: 64, min: 28, width: 600 })).toBe(64);
  });

  it("shrinks long text to fit and never goes below the minimum", () => {
    const size = fitFontSize("999,999.999999 USDC", { max: 64, min: 28, width: 600 });
    expect(size).toBeLessThan(64);
    expect(size).toBeGreaterThanOrEqual(28);
    expect(fitFontSize("x".repeat(200), { max: 64, min: 28, width: 600 })).toBe(28);
  });
});

describe("cashtag", () => {
  it("adds $ to a plain letters-and-digits symbol only", () => {
    expect(cashtag("QEPE")).toBe("$QEPE");
    expect(cashtag("A.B")).toBe("A.B");
    expect(cashtag("1INCH")).toBe("1INCH");
    expect(cashtag("ABCDEFGHIJK…")).toBe("ABCDEFGHIJK…");
  });
});

describe("shareDraft", () => {
  const base = { symbol: "QEPE", kBps: 5000, durationSec: 14_400 };

  it("says the fake pump, the target and the odds the market gave", () => {
    const text = shareDraft({ ...base, outcome: "fake", odds: "0.5" });
    expect(text).toContain("I called the fake pump on $QEPE");
    expect(text).toContain("+50% in 4 h");
    expect(text).toContain("50%");
  });

  it("has its own wording for each result", () => {
    const text = (outcome: Outcome) => shareDraft({ ...base, outcome, odds: "0.5" });
    expect(text("hold")).toContain("real pump");
    expect(text("miss")).toContain("never got");
    expect(new Set([text("fake"), text("hold"), text("miss")]).size).toBe(3);
  });

  it("leaves the odds out when they are not known, and never shows internal words", () => {
    const text = shareDraft({ ...base, outcome: "fake", odds: null });
    expect(text).not.toContain("gave");
    for (const outcome of ["fake", "hold", "miss"] as const) {
      expect(shareDraft({ ...base, outcome, odds: "0.2" })).not.toMatch(/\b(FAKE|HOLD|MISS)\b/);
    }
  });

  it("fits in a post together with a link", () => {
    expect(shareDraft({ ...base, outcome: "fake", odds: "0.5" }).length).toBeLessThan(200);
  });
});

describe("xIntentUrl", () => {
  it("opens the X post composer with the text and the link", () => {
    const url = new URL(xIntentUrl("I called it", "http://localhost:3000/markets/x?w=5"));
    expect(url.origin + url.pathname).toBe("https://x.com/intent/post");
    expect(url.searchParams.get("text")).toBe("I called it");
    expect(url.searchParams.get("url")).toBe("http://localhost:3000/markets/x?w=5");
  });
});

describe("siteOrigin", () => {
  it("defaults to the local app", () => {
    expect(siteOrigin(undefined)).toBe("http://localhost:3000");
    expect(siteOrigin("")).toBe("http://localhost:3000");
  });

  it("takes the origin of a valid URL and ignores a path or trailing slash", () => {
    expect(siteOrigin("https://holyfake.example/")).toBe("https://holyfake.example");
    expect(siteOrigin("https://holyfake.example/app")).toBe("https://holyfake.example");
  });

  it("falls back to the default for a value that is not an http(s) URL", () => {
    expect(siteOrigin("not a url")).toBe("http://localhost:3000");
    expect(siteOrigin("javascript:alert(1)")).toBe("http://localhost:3000");
  });
});

describe("shareOfPosition", () => {
  const claimable = (refund: boolean): PositionStatus => ({
    kind: "claimable",
    amount: 5_000_000n,
    refund,
    finalize: false,
  });

  it("offers the share to a winner who can claim, with the amount the claim pays", () => {
    expect(shareOfPosition(claimable(false))).toEqual({ amount: 5_000_000n });
  });

  it("offers nothing for a refund, a loss or a position that is not final", () => {
    expect(shareOfPosition(claimable(true))).toBeNull();
    const others: PositionStatus[] = [
      { kind: "open", closeTs: 1 },
      { kind: "closed" },
      { kind: "challenge", claimsOpenTs: 1, winning: true },
      { kind: "review" },
      { kind: "lost" },
    ];
    for (const status of others) expect(shareOfPosition(status), status.kind).toBeNull();
  });
});
