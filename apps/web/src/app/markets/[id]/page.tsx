import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveMarket } from "@/components/live-market";
import { MarketDetail } from "@/components/market-detail";
import { labels } from "@/data/labels";
import { getMarket, listPositions, mockNow } from "@/data/mock";
import { positionStatus } from "@/lib/positions";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: `${labels.market.title} · ${labels.appName}` };

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  // `?wallet=demo` previews the dialog as it looks with a wallet connected.
  const walletConnected = (await searchParams).wallet === "demo";

  // A slug id is a mock market: the position fixtures link to these, and they show every state
  // the API cannot produce yet. A real market id is a UUID, so the two never meet.
  const now = mockNow();
  const mock = getMarket(id, now);
  if (mock) {
    const held = listPositions(now).find((r) => r.market.id === mock.market.id);
    return (
      <MarketDetail
        candles={mock.candles}
        holding={
          held
            ? { position: held.position, status: positionStatus(held.position, held.market) }
            : null
        }
        market={mock.market}
        walletConnected={walletConnected}
      />
    );
  }
  if (!uuid.test(id)) notFound();
  return <LiveMarket id={id} walletConnected={walletConnected} />;
}
