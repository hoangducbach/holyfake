import { describe, expect, it } from "vitest";
import { planChartUpdate, toBars } from "./chart-bars";

const c = (t: number, close = "1") => ({ t, o: "1", h: "2", l: "0.5", c: close, v: "1" });

describe("toBars", () => {
  it("turns missing minutes into empty slots", () => {
    const bars = toBars([c(60), c(240)]);
    expect(bars.map((b) => b.time)).toEqual([60, 120, 180, 240]);
    expect(bars[1]).toEqual({ time: 120 });
    expect(bars[3]).toMatchObject({ time: 240, close: 1 });
  });
});

describe("planChartUpdate", () => {
  const prev = toBars([c(60), c(120), c(180)]);

  it("sets data when there is nothing drawn yet", () => {
    expect(planChartUpdate(null, prev)).toEqual({ kind: "set", bars: prev });
  });

  it("updates only the moved last candle", () => {
    const next = toBars([c(60), c(120), c(180, "5")]);
    expect(planChartUpdate(prev, next)).toEqual({ kind: "update", bars: [next[2]] });
  });

  it("updates the last candle and the new one when a minute starts", () => {
    const next = toBars([c(60), c(120), c(180, "5"), c(240)]);
    expect(planChartUpdate(prev, next)).toEqual({ kind: "update", bars: [next[2], next[3]] });
  });

  it("does nothing when nothing changed", () => {
    expect(planChartUpdate(prev, toBars([c(60), c(120), c(180)]))).toEqual({
      kind: "update",
      bars: [],
    });
  });

  it("resets when an older candle was corrected, because update cannot go back", () => {
    const next = toBars([c(60), c(120, "9"), c(180)]);
    expect(planChartUpdate(prev, next)).toEqual({ kind: "set", bars: next });
  });

  it("resets when the list shrinks or starts elsewhere", () => {
    expect(planChartUpdate(prev, toBars([c(60), c(120)])).kind).toBe("set");
    expect(planChartUpdate(prev, toBars([c(120), c(180)])).kind).toBe("set");
  });
});
