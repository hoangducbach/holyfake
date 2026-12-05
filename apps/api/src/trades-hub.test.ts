import type { Trade } from "@holyfake/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChainMarket, ScanResult } from "./trade-scanner";
import { createTradeHub, type TradeHubEvent } from "./trades-hub";

const A: ChainMarket = { id: "a", address: "addrA" };
const B: ChainMarket = { id: "b", address: "addrB" };

const trade = (signature: string, index = 0): Trade => ({
  signature,
  index,
  ts: 1_800_000_000,
  wallet: "w",
  kind: "buy",
  outcome: "HOLD",
  tokens: "1.000000",
  usdc: "0.500000",
  fee: "0.005000",
});

/** A scan the test answers by hand: each call waits for `answer`. */
function manualScan() {
  const calls: { market: ChainMarket; resolve: (r: ScanResult) => void }[] = [];
  const scan = vi.fn(
    (market: ChainMarket) =>
      new Promise<ScanResult>((resolve) => {
        calls.push({ market, resolve });
      }),
  );
  const answer = async (r: ScanResult) => {
    const call = calls.shift();
    if (!call) throw new Error("no scan pending");
    call.resolve(r);
    await vi.advanceTimersByTimeAsync(0);
  };
  return { scan, calls, answer };
}

function hub(scan: ReturnType<typeof manualScan>["scan"]) {
  return createTradeHub({
    scan,
    pollSeconds: 5,
    refreshSeconds: 15,
    refreshWaitSeconds: 3,
    log: () => {},
  });
}

const trades = (events: TradeHubEvent[]) =>
  events.flatMap((e) => (e.type === "trade" ? [`${e.trade.signature}#${e.trade.index}`] : []));

describe("trade hub", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs one poller per market from the first viewer to the last", async () => {
    const { scan, answer } = manualScan();
    const h = hub(scan);
    const stopFirst = h.watch(A, () => {});
    expect(scan).toHaveBeenCalledTimes(1);
    const stopSecond = h.watch(A, () => {});
    expect(scan).toHaveBeenCalledTimes(1);
    await answer({ trades: [], backfill: true });

    await vi.advanceTimersByTimeAsync(5000);
    expect(scan).toHaveBeenCalledTimes(2);
    // A tick while a scan is still running does not start another.
    await vi.advanceTimersByTimeAsync(5000);
    expect(scan).toHaveBeenCalledTimes(2);
    await answer({ trades: [], backfill: false });

    stopFirst();
    await vi.advanceTimersByTimeAsync(5000);
    expect(scan).toHaveBeenCalledTimes(3);
    await answer({ trades: [], backfill: false });

    stopSecond();
    stopSecond();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(scan).toHaveBeenCalledTimes(3);
    expect(scan.mock.calls.every(([m]) => m.id === "a")).toBe(true);
  });

  it("sends each new trade once to every viewer of its market, in order, and skips the backfill", async () => {
    const { scan, answer } = manualScan();
    const h = hub(scan);
    const one: TradeHubEvent[] = [];
    const two: TradeHubEvent[] = [];
    const other: TradeHubEvent[] = [];
    h.watch(A, (e) => one.push(e));
    h.watch(A, (e) => two.push(e));
    h.watch(B, (e) => other.push(e));
    // First scans of A and B: history, not news.
    await answer({ trades: [trade("old")], backfill: true });
    await answer({ trades: [trade("oldB")], backfill: true });

    await vi.advanceTimersByTimeAsync(5000);
    await answer({ trades: [trade("s1", 0), trade("s1", 1), trade("s2")], backfill: false });
    await answer({ trades: [], backfill: false });
    await vi.advanceTimersByTimeAsync(5000);
    await answer({ trades: [trade("s3")], backfill: false });
    await answer({ trades: [], backfill: false });

    expect(trades(one)).toEqual(["s1#0", "s1#1", "s2#0", "s3#0"]);
    expect(trades(two)).toEqual(trades(one));
    expect(other).toEqual([]);
  });

  it("refresh polls a stale market, shares a running scan, and waits only so long", async () => {
    const { scan, answer } = manualScan();
    const h = hub(scan);
    let done = false;
    const first = h.refresh(A).then(() => {
      done = true;
    });
    void h.refresh(A);
    expect(scan).toHaveBeenCalledTimes(1);
    await answer({ trades: [], backfill: true });
    await first;
    expect(done).toBe(true);

    // Fresh: no scan.
    await h.refresh(A);
    expect(scan).toHaveBeenCalledTimes(1);

    // Stale again, and the scan hangs: refresh gives up after the wait.
    await vi.advanceTimersByTimeAsync(15_000);
    let gaveUp = false;
    void h.refresh(A).then(() => {
      gaveUp = true;
    });
    expect(scan).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2999);
    expect(gaveUp).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(gaveUp).toBe(true);
  });

  it("refresh never throws when the scan fails, and close ends every stream", async () => {
    const scan = vi.fn(async (): Promise<ScanResult> => {
      throw new Error("429");
    });
    const h = createTradeHub({
      scan,
      pollSeconds: 5,
      refreshSeconds: 15,
      refreshWaitSeconds: 3,
      log: () => {},
    });
    await expect(h.refresh(A)).resolves.toBeUndefined();
    const events: TradeHubEvent[] = [];
    h.watch(A, (e) => events.push(e));
    h.close();
    expect(events).toEqual([{ type: "end", end: { reason: "server_closing" } }]);
    const calls = scan.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(scan.mock.calls.length).toBe(calls);
  });
});
