import type { Market } from "@/data/types";
import { apiMarketSchema } from "@/lib/api-schema";
import { toMarket } from "@/lib/market-view";

export const marketIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Server side only. Inside the container the API is reached by its service name (`API_INTERNAL_URL`);
 * `NEXT_PUBLIC_API_URL` is the address the browser uses and may not resolve from here.
 */
const apiBase = () => process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL;

/** The market, or null when the API has no such market. Throws when the API cannot be reached or read. */
export async function fetchMarketForShare(id: string): Promise<Market | null> {
  if (!marketIdPattern.test(id)) return null;
  const res = await fetch(`${apiBase()}/markets/${id}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(4_000),
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`API answered ${res.status}`);
  return toMarket(apiMarketSchema.parse(await res.json()));
}

const MAX_IMAGE_BYTES = 1_000_000;

function imageType(bytes: Uint8Array): "png" | "jpeg" | "gif" | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38)
    return "gif";
  return null;
}

/**
 * The token's picture as a data URI, or null. The card renderer cannot take a picture it cannot
 * decode (WebP, for one), and a slow or broken image host must not stop the card, so anything
 * that is not a small https PNG, JPEG or GIF that arrives quickly is left out.
 */
export async function tokenImageData(url: string | null): Promise<string | null> {
  if (!url?.startsWith("https://")) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2_500) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = bytes.length <= MAX_IMAGE_BYTES ? imageType(bytes) : null;
    return type ? `data:image/${type};base64,${Buffer.from(bytes).toString("base64")}` : null;
  } catch {
    return null;
  }
}
