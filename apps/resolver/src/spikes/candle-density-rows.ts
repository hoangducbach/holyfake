import { longestGapMinutes } from "@holyfake/core";

export interface TrendingPoolInput {
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    volume_usd: { h1?: string };
    pool_created_at: string;
  };
}

export interface PoolFilters {
  minReserveUsd: number;
  minVolumeH1Usd: number;
  minPoolAgeSec: number;
}

export interface SelectedPool {
  address: string;
  name: string;
  reserveUsd: number;
  volumeH1Usd: number;
}

export interface PoolRow extends SelectedPool {
  candlesFound: number;
  candlesExpected: number;
  longestGapMinutes: number;
}

export interface Summary {
  poolsMeasured: number;
  poolsWithReviewGap: number;
  reviewGapMinutes: number;
}

const MINUTE = 60;

function toNumber(value: string | null | undefined): number | undefined {
  if (value == null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function selectPools(
  pools: TrendingPoolInput[],
  filters: PoolFilters,
  nowSec: number,
): SelectedPool[] {
  const selected: SelectedPool[] = [];
  for (const { attributes: a } of pools) {
    const reserveUsd = toNumber(a.reserve_in_usd);
    const volumeH1Usd = toNumber(a.volume_usd.h1);
    const createdMs = Date.parse(a.pool_created_at);
    if (reserveUsd === undefined || volumeH1Usd === undefined || Number.isNaN(createdMs)) continue;
    const ageSec = nowSec - createdMs / 1000;
    if (
      reserveUsd >= filters.minReserveUsd &&
      volumeH1Usd >= filters.minVolumeH1Usd &&
      ageSec >= filters.minPoolAgeSec
    ) {
      selected.push({ address: a.address, name: a.name, reserveUsd, volumeH1Usd });
    }
  }
  return selected;
}

export function buildPoolRow(
  pool: SelectedPool,
  ohlcvList: number[][],
  openTs: number,
  closeTs: number,
): PoolRow {
  const inWindow = new Set<number>();
  for (const row of ohlcvList) {
    const ts = row[0];
    if (ts !== undefined && ts >= openTs && ts < closeTs) inWindow.add(ts);
  }
  return {
    ...pool,
    candlesFound: inWindow.size,
    candlesExpected: (closeTs - openTs) / MINUTE,
    longestGapMinutes: longestGapMinutes([...inWindow], openTs, closeTs),
  };
}

export function summarize(rows: PoolRow[], reviewGapMinutes: number): Summary {
  return {
    poolsMeasured: rows.length,
    poolsWithReviewGap: rows.filter((r) => r.longestGapMinutes >= reviewGapMinutes).length,
    reviewGapMinutes,
  };
}
