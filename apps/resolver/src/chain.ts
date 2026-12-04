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

/** Opens a market on Solana. null means "no on-chain market was created". */
export interface ChainGateway {
  createMarket(input: ChainMarketInput): Promise<{ address: string } | null>;
}

export const noopChainGateway: ChainGateway = {
  createMarket: async () => null,
};
