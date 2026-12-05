import type { Trade } from "@holyfake/core";
import { describe, expect, it } from "vitest";
import {
  afterTradeEnd,
  CALM_BATCH,
  emptyFeed,
  mergeTrades,
  parseTradeEvent,
  receive,
  toRow,
  tradeKey,
} from "./trades";

const trade = (over: Partial<Trade> = {}): Trade => ({
  signature: "sig1",
  index: 0,
  ts: 1_000,
  wallet: "WalletAAAA1111",
  kind: "buy",
  outcome: "HOLD",
  tokens: "12.5",
  usdc: "4.2",
  fee: "0.04",
  ...over,
});

const at = (n: number) => trade({ signature: `s${n}`, ts: 1_000 + n });

describe("parseTradeEvent", () => {
  it("reads a trade and an end", () => {
    expect(parseTradeEvent("trade", JSON.stringify(trade()))?.name).toBe("trade");
    expect(parseTradeEvent("end", '{"reason":"market_closed"}')).toEqual({
      name: "end",
      data: { reason: "market_closed" },
    });
  });

  it("drops what the contract does not describe", () => {
    expect(parseTradeEvent("price", "{}")).toBeNull();
    expect(parseTradeEvent("trade", "not json")).toBeNull();
    expect(parseTradeEvent("trade", JSON.stringify({ ...trade(), kind: "gift" }))).toBeNull();
    expect(parseTradeEvent("toString", "{}")).toBeNull();
  });

  it("drops a trade whose amounts are not numbers", () => {
    expect(parseTradeEvent("trade", JSON.stringify(trade({ usdc: "" })))).toBeNull();
    expect(parseTradeEvent("trade", JSON.stringify(trade({ tokens: "abc" })))).toBeNull();
  });
});

describe("afterTradeEnd", () => {
  it("stops for a closed market and reopens for the server's limits", () => {
    expect(afterTradeEnd("market_closed")).toBe("stop");
    expect(afterTradeEnd("max_duration")).toBe("reopen");
    expect(afterTradeEnd("server_closing")).toBe("reopen");
  });
});

describe("mergeTrades", () => {
  it("puts streamed trades first and lists each trade once", () => {
    const base = [at(2), at(1)];
    const merged = mergeTrades(base, [at(3), at(2)]);
    expect(merged.map(tradeKey)).toEqual(["s3:0", "s2:0", "s1:0"]);
  });

  it("tells trades of one transaction apart by index", () => {
    const merged = mergeTrades([trade({ index: 1 }), trade({ index: 0 })], []);
    expect(merged.map(tradeKey)).toEqual(["sig1:1", "sig1:0"]);
  });

  it("keeps the newest when it cuts to the cap", () => {
    const base = [at(5), at(4), at(3), at(2), at(1)];
    expect(mergeTrades(base, [at(6)], 3).map((t) => t.signature)).toEqual(["s6", "s5", "s4"]);
  });

  it("sorts a late streamed trade into place by time", () => {
    expect(mergeTrades([at(3), at(1)], [at(2)]).map((t) => t.signature)).toEqual([
      "s3",
      "s2",
      "s1",
    ]);
  });
});

describe("receive", () => {
  it("shows the newest of a batch first and counts the batch", () => {
    const feed = receive(emptyFeed, [at(1), at(2)]);
    expect(feed.streamed.map((t) => t.signature)).toEqual(["s2", "s1"]);
    expect(feed.seq).toBe(1);
    expect(feed.last.map((t) => t.signature)).toEqual(["s2", "s1"]);
  });

  it("staggers a batch from the newest row", () => {
    const feed = receive(emptyFeed, [at(1), at(2)]);
    expect(feed.fresh["s2:0"]?.delay).toBe(0);
    expect(feed.fresh["s1:0"]?.delay).toBeGreaterThan(0);
  });

  it("is calm only for a big batch", () => {
    const small = receive(emptyFeed, [at(1), at(2), at(3)].slice(0, CALM_BATCH));
    expect(Object.values(small.fresh).every((f) => !f.calm)).toBe(true);
    const big = receive(emptyFeed, [at(1), at(2), at(3), at(4)]);
    expect(Object.values(big.fresh).every((f) => f.calm)).toBe(true);
  });

  it("returns the same feed when nothing in the batch is new", () => {
    const feed = receive(emptyFeed, [at(1)]);
    expect(receive(feed, [at(1)])).toBe(feed);
    expect(receive(feed, [])).toBe(feed);
  });

  it("only counts the new trades of a batch", () => {
    const feed = receive(emptyFeed, [at(1)]);
    const next = receive(feed, [at(1), at(2)]);
    expect(next.last.map((t) => t.signature)).toEqual(["s2"]);
    expect(next.seq).toBe(2);
  });

  it("forgets the entry of a trade the cap pushed out", () => {
    let feed = emptyFeed;
    for (const n of [1, 2, 3]) feed = receive(feed, [at(n)], 2);
    expect(feed.streamed.map(tradeKey)).toEqual(["s3:0", "s2:0"]);
    expect(Object.keys(feed.fresh).sort()).toEqual(["s2:0", "s3:0"]);
  });
});

describe("toRow", () => {
  it("shows the outcome of a buy with its colour, and money with a $", () => {
    const row = toRow(trade({ outcome: "FAKE" }), null, {});
    expect(row).toMatchObject({
      id: "sig1:0",
      outcome: "fake",
      tone: "fake",
      tokens: "12.50",
      amount: "$4.20",
      mine: false,
      fresh: null,
    });
  });

  it("has no outcome for a set and gives it Pumped's colour", () => {
    const row = toRow(trade({ kind: "mint_set", outcome: null }), null, {});
    expect(row.outcome).toBeNull();
    expect(row.tone).toBe("touch");
  });

  it("marks the connected wallet as mine", () => {
    expect(toRow(trade(), "WalletAAAA1111", {}).mine).toBe(true);
    expect(toRow(trade(), "other", {}).mine).toBe(false);
  });

  it("carries a live entry", () => {
    const fresh = { "sig1:0": { delay: 0.04, calm: false } };
    expect(toRow(trade(), null, fresh).fresh).toEqual({ delay: 0.04, calm: false });
  });
});
