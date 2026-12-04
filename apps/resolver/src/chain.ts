import type { Outcome } from "@holyfake/core";

export interface ChainMarketInput {
  marketId: string;
  tokenAddress: string;
  referencePool: string;
  p0: string;
  k: string;
  kBps: number;
  durationSec: number;
  openTs: number;
  closeTs: number;
}

export interface ProposeOutcomeInput {
  marketId: string;
  outcome: Outcome;
  settlePrice: string;
  proofSha256: string;
}

export interface FlagReviewInput {
  marketId: string;
  reason: string;
}

/** The resolver's calls to Solana. Until the program is deployed every call does nothing. */
export interface ChainGateway {
  /** Opens a market. null means "no on-chain market was created". */
  createMarket(input: ChainMarketInput): Promise<{ address: string } | null>;
  proposeOutcome(input: ProposeOutcomeInput): Promise<void>;
  flagReview(input: FlagReviewInput): Promise<void>;
}

export const noopChainGateway: ChainGateway = {
  createMarket: async () => null,
  proposeOutcome: async () => {},
  flagReview: async () => {},
};
