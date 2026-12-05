/**
 * The Holyfake face on its green tile, as in the favicon (brands/Favicon.svg). Decorative: the
 * name is always written next to it.
 */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg aria-hidden className={`shrink-0 ${className}`} viewBox="0 0 512 512">
      <rect className="fill-accent" height="512" rx="112" width="512" />
      <g className="fill-accent-foreground">
        <circle cx="131" cy="173" r="48" />
        <circle cx="384" cy="173" r="48" />
        <rect height="240" rx="56.5" width="113" x="239" y="231" />
      </g>
    </svg>
  );
}
