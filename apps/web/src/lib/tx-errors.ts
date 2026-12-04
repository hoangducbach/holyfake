/**
 * Turns whatever a wallet, the RPC or the program threw into one of the few things a person can
 * act on. Errors arrive in several shapes: the raw TransactionError of a simulation or a signature
 * status, kit's SolanaError (with `context` and `cause`), and wallet errors. The walk below reads
 * all of them without depending on any one library's classes.
 */

export type FailureKind =
  | "rejected"
  | "noSol"
  | "noTokens"
  | "priceMoved"
  | "closed"
  | "tradeLimit"
  | "notClaimable"
  | "network"
  | "unknown";

/** Program error codes (packages/client/src/generated/errors/holyfake.ts). */
const PROGRAM_ERRORS: Record<number, FailureKind> = {
  6006: "closed", // MarketNotOpen
  6007: "closed", // TradingClosed
  6019: "closed", // TradingNotOpen
  6011: "notClaimable", // ChallengePeriodActive
  6012: "notClaimable", // NotRedeemable
  6014: "tradeLimit", // TradeLimitExceeded
  6015: "priceMoved", // SlippageCost
  6016: "priceMoved", // SlippageReturn
};

/** kit error codes this file reads. */
const KIT = {
  instructionCustom: 4615026,
  httpError: 8100002,
  accountNotFound: 7050003,
  insufficientFundsForFee: 7050005,
  insufficientFundsForRent: 7050031,
  blockHeightExceeded: 1,
} as const;

const NO_SOL_ERRORS = new Set([
  "InsufficientFundsForFee",
  "AccountNotFound",
  "InsufficientFundsForRent",
]);

interface Facts {
  logs: string[];
  customCodes: number[];
  txErrors: string[];
  kitCodes: number[];
  messages: string[];
  walletCode: number | null;
  names: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  return null;
}

function collect(value: unknown, facts: Facts, depth: number): void {
  if (depth > 6) return;
  if (typeof value === "string") {
    if (NO_SOL_ERRORS.has(value)) facts.txErrors.push(value);
    return;
  }
  if (!isRecord(value)) return;

  if (value instanceof Error) {
    facts.messages.push(value.message);
    facts.names.push(value.name);
  } else if (typeof value.message === "string") {
    facts.messages.push(value.message);
  }
  const code = asNumber(value.code);
  if (code === 4001) facts.walletCode = code;

  if (Array.isArray(value.logs)) {
    for (const line of value.logs) if (typeof line === "string") facts.logs.push(line);
  }
  if (Array.isArray(value.InstructionError)) {
    const detail = value.InstructionError[1];
    const custom = isRecord(detail) ? asNumber(detail.Custom) : null;
    if (custom !== null) facts.customCodes.push(custom);
  }
  for (const key of NO_SOL_ERRORS) if (key in value) facts.txErrors.push(key);

  const context = value.context;
  if (isRecord(context)) {
    const kitCode = asNumber(context.__code);
    if (kitCode !== null) {
      facts.kitCodes.push(kitCode);
      if (kitCode === KIT.instructionCustom) {
        const custom = asNumber(context.code);
        if (custom !== null) facts.customCodes.push(custom);
      }
    }
    collect(context, facts, depth + 1);
  }
  for (const key of ["cause", "err", "error"]) collect(value[key], facts, depth + 1);
}

const CUSTOM_IN_LOG = /custom program error: 0x([0-9a-f]+)/i;

export function classifyFailure(error: unknown): FailureKind {
  const facts: Facts = {
    logs: [],
    customCodes: [],
    txErrors: [],
    kitCodes: [],
    messages: [],
    walletCode: null,
    names: [],
  };
  collect(error, facts, 0);
  for (const line of facts.logs) {
    const match = CUSTOM_IN_LOG.exec(line);
    if (match?.[1]) facts.customCodes.push(Number.parseInt(match[1], 16));
  }
  const text = [...facts.messages, ...facts.logs].join("\n");

  if (facts.walletCode === 4001 || /reject|denied|cancel/i.test(facts.messages.join("\n"))) {
    return "rejected";
  }
  for (const code of facts.customCodes) {
    const kind = PROGRAM_ERRORS[code];
    if (kind) return kind;
  }
  if (
    facts.txErrors.length > 0 ||
    facts.kitCodes.some(
      (c) =>
        c === KIT.accountNotFound ||
        c === KIT.insufficientFundsForFee ||
        c === KIT.insufficientFundsForRent,
    ) ||
    /insufficient lamports/i.test(text)
  ) {
    return "noSol";
  }
  if (/insufficient funds/i.test(text)) return "noTokens";
  if (
    facts.kitCodes.includes(KIT.httpError) ||
    facts.kitCodes.includes(KIT.blockHeightExceeded) ||
    facts.names.includes("TransactionExpired") ||
    /failed to fetch|network|timed? ?out|429/i.test(facts.messages.join("\n"))
  ) {
    return "network";
  }
  return "unknown";
}
