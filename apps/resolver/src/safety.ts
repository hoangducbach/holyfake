import type { TokenSafety } from "@holyfake/db";

export type AuthorityStatus = "none" | "present" | "absent";
export type HoneypotStatus = "clean" | "unknown" | "flagged" | "absent";
export type LaunchpadStatus = "graduated" | "on_curve" | "not_launchpad";

export interface MappedSafety {
  mintAuthority: AuthorityStatus;
  freezeAuthority: AuthorityStatus;
  honeypot: HoneypotStatus;
  launchpad: LaunchpadStatus;
}

/**
 * CoinGecko sends `mint_authority` / `freeze_authority` as the string "no" or "yes" (observed on
 * BONK, USDC, USDT, JUP, wSOL and a dozen trending tokens), and null when it has no answer.
 * Only "no" proves there is no authority. "yes", or any other value such as an address, means an
 * authority exists. null or a missing key is "absent" and fails the filter.
 */
function authority(value: string | null | undefined): AuthorityStatus {
  if (value === null || value === undefined) return "absent";
  return value.toLowerCase() === "no" ? "none" : "present";
}

/**
 * `is_honeypot` is documented as boolean or "unknown". Every token seen so far, USDC included,
 * carries "unknown", so "unknown" means "not flagged". Only true marks a honeypot.
 */
function honeypot(value: boolean | string | null | undefined): HoneypotStatus {
  if (value === null || value === undefined) return "absent";
  if (value === true || value === "true") return "flagged";
  if (value === false || value === "false") return "clean";
  return "unknown";
}

/**
 * `launchpad_details` exists only for pump-style tokens. `completed: true` means the token
 * graduated to a normal AMM pool. `completed: false` (graduation_percentage under 100, or null)
 * means the token still trades on its bonding curve. A token with no `launchpad_details` key
 * (BONK, JUP, wSOL, other non-launchpad trending tokens) never had a curve.
 */
function launchpad(details: TokenSafety["launchpad_details"]): LaunchpadStatus {
  if (details === null || details === undefined) return "not_launchpad";
  return details.completed === true ? "graduated" : "on_curve";
}

export function mapSafety(raw: TokenSafety): MappedSafety {
  return {
    mintAuthority: authority(raw.mint_authority),
    freezeAuthority: authority(raw.freeze_authority),
    honeypot: honeypot(raw.is_honeypot),
    launchpad: launchpad(raw.launchpad_details),
  };
}
