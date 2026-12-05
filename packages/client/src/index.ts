/**
 * Typed client for the Holyfake program. `generated/` is Codama output from programs/idl; the
 * rest is the hand-written layer: PDAs, LMSR quotes, account decoding, instruction builders.
 */

export {
  type ConfigAccount,
  decodeConfigAccount,
  decodeMarketAccount,
  fetchAccountData,
  type MarketAccount,
  type MarketStatus,
  type MultipleAccountsRpc,
} from "./accounts";
export {
  type CreateMarketParams,
  createMarketInstruction,
  finalizeInstruction,
  flagReviewInstruction,
  type InitConfigArgs,
  initConfigInstruction,
  programDataAddress,
  proposeOutcomeInstruction,
} from "./admin";
export * as generated from "./generated";
export { HOLYFAKE_PROGRAM_ADDRESS } from "./generated";
export {
  buyInstructions,
  buyPumpedInstructions,
  COMPUTE_UNITS,
  mergeSetInstructions,
  mintSetInstructions,
  redeemInstructions,
  sellInstructions,
  type UserFlowInput,
} from "./instructions";
export {
  B_MAX,
  B_MIN,
  type BuyQuote,
  fee,
  formatPrice,
  type LmsrState,
  lmsrCost,
  lmsrPrices,
  maxCostWithSlippage,
  minReturnWithSlippage,
  type PumpedQuote,
  type Q,
  Q64_ONE,
  quoteBuy,
  quoteBuyPumped,
  quoteSell,
  type SellQuote,
  subsidy,
} from "./lmsr";
export {
  createMetadataInstruction,
  type DecodedMetadata,
  decodeMetadataAccount,
  decodeMintAuthority,
  METADATA_ACCOUNT_SIZE,
  type MetadataPlan,
  metadataAddress,
  metadataCreateCostLamports,
  planMetadata,
  TOKEN_METADATA_PROGRAM_ADDRESS,
  type TokenMetadataFields,
  updateMetadataInstruction,
} from "./metadata";
export {
  configAddress,
  feeVaultAddress,
  type MarketAddresses,
  type MarketKey,
  marketAddress,
  marketAddresses,
  type OutcomeIndex,
  outcomeMintAddress,
  vaultAddress,
} from "./pda";
export {
  createLimitedRpc,
  createLimiter,
  type RpcLimits,
  retryable,
  retryDelayMs,
  withRetry,
} from "./rpc-limit";
export {
  buildTransactionMessage,
  type SolanaRpc,
  sendInstructions,
  signerFromKeypairJson,
  TransactionFailedError,
} from "./send";
export {
  associatedTokenAddress,
  createTestUsdcInstructions,
  MINT_ACCOUNT_SIZE,
  mintUsdcInstructions,
  testUsdcMintAddress,
  tokenAccountAmount,
  transferSolInstruction,
  USDC_DECIMALS,
} from "./token";
export { fromUsdc, hashBytes, toMicro, toUsd18 } from "./units";
