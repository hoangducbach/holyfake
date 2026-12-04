/** Conversions between the backend's decimal strings and the program's integers. */

const DECIMAL = /^(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** A non-negative decimal times 10^scale, rounded down. Accepts exponent notation. */
function scaleDecimal(value: string, scale: number): bigint {
  const match = DECIMAL.exec(value.trim());
  if (!match) throw new RangeError(`not a non-negative decimal: "${value}"`);
  const [, whole = "", frac = "", exp = "0"] = match;
  const digits = BigInt(whole + frac);
  const shift = scale + Number(exp) - frac.length;
  return shift >= 0 ? digits * 10n ** BigInt(shift) : digits / 10n ** BigInt(-shift);
}

/** A USD price or level as the program stores it: u128, USD × 10^18. */
export function toUsd18(decimal: string): bigint {
  return scaleDecimal(decimal, 18);
}

/** Whole USDC (or outcome tokens) to base units, 6 decimals. */
export function toMicro(amount: number): bigint {
  return scaleDecimal(String(amount), 6);
}

/** Base units (6 decimals) to a decimal string: 1234567n → "1.234567". */
export function fromUsdc(micro: bigint): string {
  const sign = micro < 0n ? "-" : "";
  const abs = micro < 0n ? -micro : micro;
  return `${sign}${abs / 1_000_000n}.${(abs % 1_000_000n).toString().padStart(6, "0")}`;
}

/** A sha256 hex string as the 32 bytes the program stores. */
export function hashBytes(sha256Hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]{64}$/.test(sha256Hex)) throw new RangeError("expected 64 hex digits");
  return Uint8Array.from({ length: 32 }, (_, i) =>
    Number.parseInt(sha256Hex.slice(2 * i, 2 * i + 2), 16),
  );
}
