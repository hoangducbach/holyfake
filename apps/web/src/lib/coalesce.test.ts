import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coalesce } from "./coalesce";

describe("coalesce", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs the first call at once", () => {
    const fn = vi.fn();
    coalesce(fn, 500).call();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("folds a burst into one trailing run", () => {
    const fn = vi.fn();
    const c = coalesce(fn, 500);
    c.call();
    for (let i = 0; i < 9; i++) {
      vi.advanceTimersByTime(50);
      c.call();
    }
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("runs again at once after a quiet spell", () => {
    const fn = vi.fn();
    const c = coalesce(fn, 500);
    c.call();
    vi.advanceTimersByTime(2000);
    c.call();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("never runs more than once per window", () => {
    const fn = vi.fn();
    const c = coalesce(fn, 500);
    for (let i = 0; i < 100; i++) {
      c.call();
      vi.advanceTimersByTime(100);
    }
    expect(fn.mock.calls.length).toBeLessThanOrEqual(21);
  });

  it("cancel drops the pending run", () => {
    const fn = vi.fn();
    const c = coalesce(fn, 500);
    c.call();
    c.call();
    c.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
