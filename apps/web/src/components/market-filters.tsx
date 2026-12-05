"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { labels } from "@/data/labels";
import { type DurationFilter, durationOptions, type KFilter, kOptions } from "@/lib/filters";
import { formatDuration, formatKLevel } from "@/lib/format";

function FilterGroup<T extends string>({
  label,
  options,
  value,
  format,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  format: (v: T) => string;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-muted [.light_&]:text-foreground" id={id}>
        {label}
      </span>
      <ToggleButtonGroup
        aria-labelledby={id}
        disallowEmptySelection
        size="lg"
        selectedKeys={[value]}
        selectionMode="single"
        onSelectionChange={(keys) => {
          const next = options.find((o) => keys.has(o));
          if (next !== undefined) onChange(next);
        }}
      >
        {options.map((option, i) => (
          <ToggleButton key={option} className="tabular-nums" id={option}>
            {i > 0 ? <ToggleButtonGroup.Separator /> : null}
            {option === "all" ? labels.filters.all : format(option)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}

/** Filters live in the URL, so the server renders the filtered list and a filter can be shared. */
export function MarketFilters({ k, duration }: { k: KFilter; duration: DurationFilter }) {
  const router = useRouter();
  const go = (nextK: KFilter, nextDuration: DurationFilter) => {
    const params = new URLSearchParams();
    if (nextK !== "all") params.set("k", nextK);
    if (nextDuration !== "all") params.set("d", nextDuration);
    const query = params.toString();
    router.replace(query ? `/app?${query}` : "/app", { scroll: false });
  };

  return (
    <div className="flex flex-wrap gap-x-6 gap-y-4">
      <FilterGroup
        format={(v) => formatKLevel(Number(v))}
        label={labels.filters.kLevel}
        options={kOptions}
        value={k}
        onChange={(v) => go(v, duration)}
      />
      <FilterGroup
        format={(v) => formatDuration(Number(v))}
        label={labels.filters.duration}
        options={durationOptions}
        value={duration}
        onChange={(v) => go(k, v)}
      />
    </div>
  );
}
