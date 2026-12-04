import { describe, expect, it } from "vitest";
import { classifyFailure } from "./tx-errors";

/** What our simulation step throws: the RPC's `err` and the program logs. */
const simulation = (err: unknown, logs: string[] = []) =>
  Object.assign(new Error("simulation failed"), { name: "SimulationFailed", err, logs });

describe("classifyFailure", () => {
  it("reads a price moved past max_cost or min_return from the program's error code", () => {
    expect(classifyFailure(simulation({ InstructionError: [3, { Custom: 6015 }] }))).toBe(
      "priceMoved",
    );
    expect(classifyFailure(simulation({ InstructionError: [3, { Custom: 6016n }] }))).toBe(
      "priceMoved",
    );
  });

  it("reads the code from the logs when the error object has none", () => {
    const logs = ["Program 2vi4 failed: custom program error: 0x177f"];
    expect(classifyFailure(simulation("whatever", logs))).toBe("priceMoved");
  });

  it("reads kit's SolanaError for a custom instruction error", () => {
    const kitError = Object.assign(new Error("x"), {
      context: { __code: -32002, logs: [] },
      cause: Object.assign(new Error("y"), { context: { __code: 4615026, code: 6007, index: 2 } }),
    });
    expect(classifyFailure(kitError)).toBe("closed");
  });

  it("calls a market that stopped trading closed", () => {
    for (const code of [6006, 6007, 6019]) {
      expect(classifyFailure(simulation({ InstructionError: [2, { Custom: code }] }))).toBe(
        "closed",
      );
    }
  });

  it("knows the per-trade limit and claims that are not open", () => {
    expect(classifyFailure(simulation({ InstructionError: [2, { Custom: 6014 }] }))).toBe(
      "tradeLimit",
    );
    expect(classifyFailure(simulation({ InstructionError: [1, { Custom: 6011 }] }))).toBe(
      "notClaimable",
    );
    expect(classifyFailure(simulation({ InstructionError: [1, { Custom: 6012 }] }))).toBe(
      "notClaimable",
    );
  });

  it("tells missing SOL for fees from missing tokens", () => {
    expect(classifyFailure(simulation("InsufficientFundsForFee"))).toBe("noSol");
    expect(classifyFailure(simulation("AccountNotFound"))).toBe("noSol");
    expect(classifyFailure(simulation({ InsufficientFundsForRent: { account_index: 0 } }))).toBe(
      "noSol",
    );
    expect(
      classifyFailure(
        simulation({ InstructionError: [1, { Custom: 1 }] }, [
          "Transfer: insufficient lamports 0, need 2039280",
        ]),
      ),
    ).toBe("noSol");
    expect(
      classifyFailure(
        simulation({ InstructionError: [4, { Custom: 1 }] }, [
          "Program log: Error: insufficient funds",
        ]),
      ),
    ).toBe("noTokens");
  });

  it("recognises a person closing the wallet window", () => {
    expect(classifyFailure({ code: 4001, message: "User rejected the request." })).toBe("rejected");
    expect(classifyFailure(new Error("Transaction cancelled by user"))).toBe("rejected");
    expect(classifyFailure(new Error("Approval Denied"))).toBe("rejected");
  });

  it("calls rate limits, HTTP failures and a dropped transaction a network problem", () => {
    const http = (statusCode: number) =>
      Object.assign(new Error("HTTP error"), { context: { __code: 8100002, statusCode } });
    expect(classifyFailure(http(429))).toBe("network");
    expect(classifyFailure(http(503))).toBe("network");
    expect(classifyFailure(new TypeError("Failed to fetch"))).toBe("network");
    expect(
      classifyFailure(Object.assign(new Error("expired"), { name: "TransactionExpired" })),
    ).toBe("network");
  });

  it("falls back to unknown", () => {
    expect(classifyFailure(simulation({ InstructionError: [3, { Custom: 6017 }] }))).toBe(
      "unknown",
    );
    expect(classifyFailure("boom")).toBe("unknown");
    expect(classifyFailure(null)).toBe("unknown");
  });
});
