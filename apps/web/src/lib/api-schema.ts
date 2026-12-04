import { marketListSchema, marketSchema } from "@holyfake/core";
import { z } from "zod";

/**
 * The contract's market plus the fields the API adds after settlement. They are all optional and
 * nullable, so a market from before settlement existed, or an API that has not shipped them yet,
 * still parses. Fold them into `marketSchema` in core once the API serves them.
 */
export const apiMarketSchema = marketSchema.extend({
  outcome: z.string().nullish(),
  settlePrice: z.string().nullish(),
  touched: z.boolean().nullish(),
  held: z.boolean().nullish(),
  proposedAt: z.number().int().nullish(),
  claimableAt: z.number().int().nullish(),
  reviewReason: z.string().nullish(),
  proofSha256: z.string().nullish(),
  proofUrl: z.string().nullish(),
});

export const apiMarketListSchema = marketListSchema.extend({ markets: z.array(apiMarketSchema) });

export type ApiMarket = z.infer<typeof apiMarketSchema>;
