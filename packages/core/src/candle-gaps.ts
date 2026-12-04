const MINUTE = 60;

export function longestGapMinutes(
  candleOpenTimes: number[],
  openTs: number,
  closeTs: number,
): number {
  const inPeriod = candleOpenTimes.filter((t) => t >= openTs && t < closeTs).sort((a, b) => a - b);
  let longest = 0;
  let previousEnd = openTs;
  for (const t of inPeriod) {
    longest = Math.max(longest, (t - previousEnd) / MINUTE);
    previousEnd = t + MINUTE;
  }
  return Math.max(longest, (closeTs - previousEnd) / MINUTE);
}
