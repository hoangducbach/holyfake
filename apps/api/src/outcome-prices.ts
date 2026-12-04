import type { OutcomePrices } from "@holyfake/core";

/**
 * Placeholder until the on-chain LMSR prices are readable: an even split that sums to 1.
 * This is the single place to replace when the chain exists.
 */
export function placeholderOutcomePrices(): OutcomePrices {
  return { miss: "0.3333", hold: "0.3333", fake: "0.3334" };
}
