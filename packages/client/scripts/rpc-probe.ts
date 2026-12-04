/** Fires `n` getSlot reads through the limited RPC at once and prints timing and retries. */
import { createLimitedRpc } from "../src/rpc-limit";

const url = process.argv[2] ?? "https://api.devnet.solana.com";
const n = Number(process.argv[3] ?? 20);
const limits = {
  maxConcurrent: 2,
  minSpacingMs: 250,
  maxRetries: 5,
  baseDelayMs: 500,
  maxDelayMs: 8000,
};
const retries: string[] = [];
const rpc = createLimitedRpc(url, limits, (r) =>
  retries.push(`${r.method}#${r.attempt} ${r.delayMs}ms ${r.error}`),
);
const start = Date.now();
const slots = await Promise.all(Array.from({ length: n }, () => rpc.getSlot().send()));
console.log(
  `${n} reads in ${Date.now() - start} ms, last slot ${slots.at(-1)}, retries ${retries.length}`,
);
for (const r of retries) console.log(`  retry ${r}`);
