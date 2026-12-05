import { labels } from "@/data/labels";

/** The Holyfake mark, in the version drawn for the current theme. */
export function Logo({ className = "h-9 w-auto" }: { className?: string }) {
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: a small static SVG; next/image adds nothing */}
      <img
        alt={labels.appName}
        className={`${className} [.light_&]:hidden`}
        height={384}
        src="/brand/logo-dark.svg"
        width={512}
      />
      {/* biome-ignore lint/performance/noImgElement: a small static SVG; next/image adds nothing */}
      <img
        alt={labels.appName}
        className={`${className} hidden [.light_&]:block`}
        height={384}
        src="/brand/logo-light.svg"
        width={512}
      />
    </>
  );
}
