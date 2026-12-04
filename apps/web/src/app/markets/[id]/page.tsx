import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveMarket } from "@/components/live-market";
import { labels } from "@/data/labels";

type Params = Promise<{ id: string }>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: `${labels.market.title} · ${labels.appName}` };

export default async function MarketPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  return <LiveMarket id={id} />;
}
