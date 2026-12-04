import { Link } from "@heroui/react";
import { labels } from "@/data/labels";

/** MASTER.md 5.9: shown wherever a price or a candle is. */
export function Attribution({ className }: { className?: string }) {
  return (
    <Link
      className={`text-sm ${className ?? ""}`}
      href={labels.attribution.href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {labels.attribution.text}
      <Link.Icon aria-hidden />
    </Link>
  );
}
