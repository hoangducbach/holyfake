import { actionGetResponseSchema, type Market } from "@holyfake/core";
import { describe, expect, it } from "vitest";
import { actionDescription, actionIcon, actionTitle, buildActionGet } from "./blink-action";

const FALLBACK = "https://api.example.com/actions/icon.svg";
const ID = "0b8f1c1e-2c1a-4f0e-9d51-0a8f3d6a1111";

function market(over: Partial<Market> = {}): Market {
  return {
    id: ID,
    token: { address: "Tok", symbol: "QI", name: "Quantum Inu", imageUrl: null },
    kBps: 5000,
    durationSec: 14_400,
    outcomePrices: { miss: "0.120000", hold: "0.580000", fake: "0.300000" },
    dumpChance: "0.340909",
    ...over,
  } as Market;
}

describe("actionIcon", () => {
  it("keeps a token image that is an https PNG, WebP or SVG", () => {
    for (const url of [
      "https://coin-images.coingecko.com/coins/images/1/large/x.png?1700000000",
      "https://assets.example.com/a.webp",
      "https://assets.example.com/a.SVG",
      "https://assets.geckoterminal.com/w18jhnpw3km16e9682j4b7e0myuv",
    ]) {
      expect(actionIcon(url, FALLBACK)).toBe(url);
    }
  });

  it("falls back for no image, a non-https URL, or a type the spec does not allow", () => {
    for (const url of [
      null,
      "http://assets.example.com/a.png",
      "https://assets.example.com/a.jpg",
      "https://assets.example.com/a.gif",
      "not a url",
    ]) {
      expect(actionIcon(url, FALLBACK)).toBe(FALLBACK);
    }
  });
});

describe("action text", () => {
  it("asks the product question with the level and duration", () => {
    expect(actionTitle(market())).toBe("Does $QI reach +50% in 4 h, and stay there?");
    expect(actionTitle(market({ kBps: 2500, durationSec: 3600 }))).toBe(
      "Does $QI reach +25% in 1 h, and stay there?",
    );
    expect(actionTitle(market({ kBps: 10_000 }))).toBe(
      "Does $QI reach +100% in 4 h, and stay there?",
    );
  });

  it("falls back to the token name when there is no symbol", () => {
    const m = market({
      token: { address: "Tok", symbol: null, name: "Quantum Inu", imageUrl: null },
    });
    expect(actionTitle(m)).toBe("Does Quantum Inu reach +50% in 4 h, and stay there?");
  });

  it("describes the prices, the dump chance and the data source on one line", () => {
    const d = actionDescription(market());
    expect(d).toBe(
      "Real pump 0.58, Fake pump 0.30, Never got there 0.12 USDC. 34% chance it dumps if it gets there. Data by CoinGecko API",
    );
    expect(d).not.toContain("\n");
  });

  it("leaves the dump chance out when there is none", () => {
    expect(actionDescription(market({ dumpChance: null }))).not.toContain("dumps");
  });
});

describe("buildActionGet", () => {
  const view = {
    origin: "https://api.example.com",
    presetsUsdc: [5, 10],
    minUsdc: 1,
    maxUsdc: 100,
  };

  it("matches the Actions GET shape", () => {
    const body = buildActionGet(market(), view, FALLBACK);
    expect(actionGetResponseSchema.parse(body)).toEqual(body);
    expect(body.type).toBe("action");
    expect(body.icon).toMatch(/^https?:\/\//);
  });

  it("links a preset per amount and a custom amount for each of the three outcomes", () => {
    const { actions } = buildActionGet(market(), view, FALLBACK).links;
    expect(actions.map((a) => a.label)).toEqual([
      "Real pump 5 USDC",
      "Real pump 10 USDC",
      "Real pump",
      "Fake pump 5 USDC",
      "Fake pump 10 USDC",
      "Fake pump",
      "Never got there 5 USDC",
      "Never got there 10 USDC",
      "Never got there",
    ]);
    const base = `https://api.example.com/actions/markets/${ID}/buy`;
    expect(actions[0]).toEqual({
      type: "transaction",
      href: `${base}?outcome=hold&amount=5`,
      label: "Real pump 5 USDC",
    });
    expect(actions[5]).toEqual({
      type: "transaction",
      href: `${base}?outcome=fake&amount={amount}`,
      label: "Fake pump",
      parameters: [
        { type: "number", name: "amount", label: "USDC amount", required: true, min: 1, max: 100 },
      ],
    });
    expect(actions[6]?.href).toBe(`${base}?outcome=miss&amount=5`);
  });

  it("keeps every label within 5 words", () => {
    for (const a of buildActionGet(market(), view, FALLBACK).links.actions) {
      expect(a.label.split(" ").length).toBeLessThanOrEqual(5);
    }
  });
});
