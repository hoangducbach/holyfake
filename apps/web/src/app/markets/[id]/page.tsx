import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveMarket } from "@/components/live-market";
import { labels } from "@/data/labels";
import { shareMetadata } from "./share-card/metadata";

type Params = Promise<{ id: string }>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ w?: string | string[] }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { w } = await searchParams;
  return {
    title: `${labels.market.title} · ${labels.appName}`,
    ...(uuid.test(id) ? await shareMetadata(id, typeof w === "string" ? w : null) : {}),
  };
}

export default async function MarketPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  return <LiveMarket id={id} />;
}
