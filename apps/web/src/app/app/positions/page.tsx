import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PositionsView } from "@/components/positions-view";
import { labels } from "@/data/labels";

export const metadata: Metadata = { title: `${labels.positions.title} · ${labels.appName}` };

export default function PositionsPage() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader subtitle={labels.positions.subtitle} title={labels.positions.title} />
      <PositionsView />
    </div>
  );
}
