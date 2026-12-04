import type { Market, Position } from "@/data/types";

/** Where a position stands, derived from its market's state. */
export type PositionStatus =
  | { kind: "open"; closeTs: number }
  | { kind: "challenge"; claimsOpenTs: number; winning: boolean }
  | { kind: "review" }
  | { kind: "claimable"; amount: number; refund: boolean }
  | { kind: "lost" };

export function positionStatus(position: Position, market: Market): PositionStatus {
  const shares = Number(position.shares);
  switch (market.state) {
    // Positions are mock data and never sit on a closed market; this keeps the switch complete.
    case "closed":
    case "open":
      return { kind: "open", closeTs: market.closeTs };
    case "proposed":
      return {
        kind: "challenge",
        claimsOpenTs: market.settlement.claimsOpenTs,
        winning: market.settlement.outcome === position.outcome,
      };
    case "under_review":
      return { kind: "review" };
    case "finalized":
      return market.settlement.outcome === position.outcome
        ? { kind: "claimable", amount: shares, refund: false }
        : { kind: "lost" };
    case "voided":
      return {
        kind: "claimable",
        amount: Math.floor(shares * Number(market.closingPrices[position.outcome]) * 1e6) / 1e6,
        refund: true,
      };
  }
}

export type PositionGroup = "claimable" | "waiting" | "lost";

export function positionGroup(status: PositionStatus): PositionGroup {
  if (status.kind === "claimable") return "claimable";
  if (status.kind === "lost") return "lost";
  return "waiting";
}

export function summarize(rows: Array<{ position: Position; status: PositionStatus }>) {
  let claimable = 0;
  let claimableCount = 0;
  let waiting = 0;
  let waitingCount = 0;
  let lost = 0;
  let lostCount = 0;
  for (const { position, status } of rows) {
    const group = positionGroup(status);
    if (group === "claimable" && status.kind === "claimable") {
      claimable += status.amount;
      claimableCount++;
    } else if (group === "waiting") {
      waiting += Number(position.cost);
      waitingCount++;
    } else {
      lost += Number(position.cost);
      lostCount++;
    }
  }
  return { claimable, claimableCount, waiting, waitingCount, lost, lostCount };
}
