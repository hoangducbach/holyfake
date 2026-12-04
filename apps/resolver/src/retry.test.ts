import { describe, expect, it, vi } from "vitest";
import { retry } from "./retry";

describe("retry", () => {
  it("returns the first success without sleeping", async () => {
    const sleep = vi.fn(async () => {});
    const task = vi.fn(async () => "ok");
    await expect(retry(task, { attempts: 3, delayMs: 500, sleep })).resolves.toBe("ok");
    expect(task).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries after failures, sleeping the delay between attempts", async () => {
    const sleep = vi.fn(async () => {});
    const task = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("starting"))
      .mockRejectedValueOnce(new Error("starting"))
      .mockResolvedValue("ok");
    await expect(retry(task, { attempts: 5, delayMs: 500, sleep })).resolves.toBe("ok");
    expect(task).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[500], [500]]);
  });

  it("throws the last error once attempts run out", async () => {
    const sleep = vi.fn(async () => {});
    const task = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("first"))
      .mockRejectedValue(new Error("last"));
    await expect(retry(task, { attempts: 3, delayMs: 10, sleep })).rejects.toThrow("last");
    expect(task).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("reports each failed attempt that will be retried", async () => {
    const onRetry = vi.fn();
    const task = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue("ok");
    await retry(task, { attempts: 3, delayMs: 1, sleep: async () => {}, onRetry });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry.mock.calls[0]?.[0]).toBe(1);
  });
});
