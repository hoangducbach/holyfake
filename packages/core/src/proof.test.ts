import { describe, expect, it } from "vitest";
import { buildProof, type ProofInput } from "./proof";

const input: ProofInput = {
  market: { id: "m1", duration: 3600, k_bps: 2500 },
  source: {
    endpoint: "/onchain/networks/solana/pools/P/ohlcv/minute",
    parameters: { aggregate: 1, limit: 70 },
    fetchedAt: "2026-12-04T11:00:00Z",
    attribution: "Data by CoinGecko API",
  },
  pool: "P",
  openTs: 60,
  closeTs: 120,
  p0: "1e-9",
  k: "0.00000000125",
  candles: [
    { t: 60, o: "1e-9", h: "2e-9", l: "5e-10", c: "1.5e-9", v: "1000" },
    { t: 0, o: "1", h: "1", l: "1", c: "1", v: "1" },
  ],
  s: "0.0000000015",
  touched: true,
  held: true,
  outcome: "HOLD",
};

const expectedJson =
  '{"candles":[{"c":"0.0000000015","h":"0.000000002","l":"0.0000000005","o":"0.000000001","t":"60","v":"1000"}],' +
  '"close_ts":"120","held":true,"k":"0.00000000125","market":{"duration":"3600","id":"m1","k_bps":"2500"},' +
  '"open_ts":"60","outcome":"HOLD","p0":"0.000000001","pool":"P","s":"0.0000000015",' +
  '"source":{"attribution":"Data by CoinGecko API","endpoint":"/onchain/networks/solana/pools/P/ohlcv/minute",' +
  '"fetchedAt":"2026-12-04T11:00:00Z","parameters":{"aggregate":"1","limit":"70"}},"touched":true}';

describe("buildProof", () => {
  it("emits sorted keys, numbers as strings, no whitespace, in-period candles only", () => {
    expect(buildProof(input).json).toBe(expectedJson);
  });

  it("hashes the UTF-8 bytes with sha256, hex", () => {
    expect(buildProof(input).sha256).toBe(
      "9975d9bcf15397a9db179add0eb98531900c81324874c4a7fff5aff9eef51d4d",
    );
  });

  it("is identical for differently ordered input objects and candles", () => {
    const reordered: ProofInput = {
      outcome: "HOLD",
      held: true,
      touched: true,
      s: "0.0000000015",
      candles: [...input.candles].reverse(),
      k: "0.00000000125",
      p0: "1e-9",
      closeTs: 120,
      openTs: 60,
      pool: "P",
      source: {
        parameters: { limit: 70, aggregate: 1 },
        attribution: "Data by CoinGecko API",
        fetchedAt: "2026-12-04T11:00:00Z",
        endpoint: "/onchain/networks/solana/pools/P/ohlcv/minute",
      },
      market: { k_bps: 2500, id: "m1", duration: 3600 },
    };
    expect(buildProof(reordered)).toEqual(buildProof(input));
  });

  it("escapes strings like JSON.stringify", () => {
    const p = buildProof({ ...input, pool: 'a"b\\c\n' });
    expect(p.json).toContain('"pool":"a\\"b\\\\c\\n"');
  });
});
