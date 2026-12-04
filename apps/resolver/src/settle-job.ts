import type { HolyfakeConfig } from "@holyfake/config";
import { buildProof, type Candle, type SettleResult, settle } from "@holyfake/core";
import type { ChainGateway } from "./chain";
import type { DueMarket, SettleStore } from "./store";
import type { Logger } from "./types";

/** A market whose candles still cannot be fetched this long after close_ts goes under review. */
export const FETCH_FAILURE_REVIEW_SEC = 30 * 60;

const CANDLES_ENDPOINT = "/onchain/networks/solana/pools/{pool}/ohlcv/minute";

export type Readiness = "compute" | "wait" | "fetch_failed";

/**
 * Candle data is complete for a market once the pool was fetched at or after close_ts, because
 * then the last minute of the period is finished and stored. Until then settlement waits, up to
 * 30 minutes after close_ts.
 */
export function readiness(input: {
  fetchedAt: number | null;
  closeTs: number;
  now: number;
}): Readiness {
  if (input.fetchedAt !== null && input.fetchedAt >= input.closeTs) return "compute";
  return input.now >= input.closeTs + FETCH_FAILURE_REVIEW_SEC ? "fetch_failed" : "wait";
}

export function buildSettleProof(
  market: DueMarket,
  result: Extract<SettleResult, { status: "resolved" }>,
  candles: Candle[],
  fetchedAt: number,
): { json: string; sha256: string } {
  return buildProof({
    market: {
      id: market.id,
      token: market.tokenAddress,
      k_bps: market.kBps,
      duration_sec: market.durationSec,
    },
    source: {
      endpoint: CANDLES_ENDPOINT,
      parameters: { aggregate: "1", currency: "usd", token: "base" },
      fetched_at: fetchedAt,
      attribution: "Data by CoinGecko API",
    },
    pool: market.referencePool,
    openTs: market.openTs,
    closeTs: market.closeTs,
    p0: market.p0,
    k: market.k,
    candles,
    s: result.settlePrice,
    touched: result.touched,
    held: result.held,
    outcome: result.outcome,
  });
}

export interface SettleDeps {
  store: SettleStore;
  chain: ChainGateway;
  now: () => number;
  log: Logger;
  rules: HolyfakeConfig["settle"];
}

export interface SettleSummary {
  due: number;
  proposed: number;
  reviewed: number;
  waiting: number;
  finalized: number;
  errors: number;
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * One pass: settle every market past close_ts + delay that has no result, then finalize proposed
 * markets whose challenge period is over. Each step is guarded in the store by the market's
 * state, so running it twice never changes a stored result or proof.
 */
export async function runSettle(deps: SettleDeps): Promise<SettleSummary> {
  const now = deps.now();
  const { rules } = deps;
  const due = await deps.store.listDue(now, rules.settleDelaySec);
  const summary: SettleSummary = {
    due: due.length,
    proposed: 0,
    reviewed: 0,
    waiting: 0,
    finalized: 0,
    errors: 0,
  };

  const review = async (market: DueMarket, reason: string) => {
    if (!(await deps.store.saveReview(market.id, reason))) return;
    summary.reviewed++;
    deps.log.info("market under review", { marketId: market.id, reason });
    try {
      await deps.chain.flagReview({ marketId: market.id, reason });
    } catch (error) {
      summary.errors++;
      deps.log.error("chain flagReview failed", {
        marketId: market.id,
        error: describeError(error),
      });
    }
  };

  for (const market of due) {
    try {
      const fetchedAt = await deps.store.poolFetchedAt(market.referencePool);
      const ready = readiness({ fetchedAt, closeTs: market.closeTs, now });
      if (ready === "wait") {
        summary.waiting++;
        continue;
      }
      if (ready === "fetch_failed" || fetchedAt === null) {
        await review(market, "candle_fetch_failed");
        continue;
      }
      const candles = await deps.store.candlesBetween(
        market.referencePool,
        market.openTs,
        market.closeTs,
      );
      const result = settle({
        candles,
        openTs: market.openTs,
        closeTs: market.closeTs,
        k: market.k,
        rules,
      });
      if (result.status === "review") {
        await review(market, result.reason);
        continue;
      }
      const proof = buildSettleProof(market, result, candles, fetchedAt);
      const saved = await deps.store.saveProposal(market.id, {
        outcome: result.outcome,
        settlePrice: result.settlePrice,
        touched: result.touched,
        held: result.held,
        touchedAt: result.touchedAt,
        proposedAt: now,
        proof,
      });
      if (!saved) continue;
      summary.proposed++;
      deps.log.info("market proposed", {
        marketId: market.id,
        outcome: result.outcome,
        proofSha256: proof.sha256,
      });
      try {
        await deps.chain.proposeOutcome({
          marketId: market.id,
          outcome: result.outcome,
          settlePrice: result.settlePrice,
          proofSha256: proof.sha256,
        });
      } catch (error) {
        summary.errors++;
        deps.log.error("chain proposeOutcome failed", {
          marketId: market.id,
          error: describeError(error),
        });
      }
    } catch (error) {
      summary.errors++;
      deps.log.error("settle failed", { marketId: market.id, error: describeError(error) });
    }
  }

  summary.finalized = await deps.store.finalizeDue(now, rules.challengePeriodSec);
  return summary;
}
