"use client";

import {
  Button,
  Chip,
  Drawer,
  Label,
  ListBox,
  SearchField,
  Select,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { Check, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { labels } from "@/data/labels";
import {
  type DurationFilter,
  durationOptions,
  isFiltered,
  type KFilter,
  kOptions,
  MAX_SEARCH_LENGTH,
  type MarketQuery,
  type SortKey,
  type StatusFilter,
  secondaryCount,
  serializeQuery,
  sortOptions,
  statusOptions,
} from "@/lib/filters";
import { formatDuration, formatKLevel } from "@/lib/format";
import { appPath } from "@/lib/routes";

/** How long typing rests before it reaches the URL. */
const SEARCH_DEBOUNCE_MS = 250;

const statusLabel: Record<StatusFilter, string> = {
  all: labels.filters.statusAll,
  open: labels.filters.statusOpen,
  ended: labels.filters.statusEnded,
};

const sortLabel: Record<SortKey, string> = {
  closing: labels.filters.sortClosing,
  newest: labels.filters.sortNewest,
  dump_high: labels.filters.sortDumpHigh,
  dump_low: labels.filters.sortDumpLow,
};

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
            {format(option)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}

/** The search box. Typing reaches the URL after a short rest; the URL changing resets the box. */
function SearchBox({ value, onCommit }: { value: string; onCommit: (q: string) => void }) {
  const [text, setText] = useState(value);
  const committed = useRef(value);

  // A change that came from outside (Clear filters, the back button) replaces what is typed.
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    if (text.trim() === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = text.trim();
      onCommit(committed.current);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, onCommit]);

  return (
    <SearchField
      className="w-full md:w-72"
      maxLength={MAX_SEARCH_LENGTH}
      name="q"
      value={text}
      onChange={setText}
    >
      <Label>{labels.filters.searchLabel}</Label>
      <SearchField.Group className="min-h-11">
        <SearchField.SearchIcon />
        <SearchField.Input className="w-full" placeholder={labels.filters.searchPlaceholder} />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  );
}

function SortSelect({ value, onChange }: { value: SortKey; onChange: (v: SortKey) => void }) {
  return (
    <Select
      className="w-full md:w-56"
      value={value}
      onChange={(next) => {
        const key = sortOptions.find((o) => o === next);
        if (key) onChange(key);
      }}
    >
      <Label>{labels.filters.sort}</Label>
      <Select.Trigger className="min-h-11">
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {sortOptions.map((option) => (
            <ListBox.Item key={option} id={option} textValue={sortLabel[option]}>
              {sortLabel[option]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

/** Every filter but the search: the desktop bar shows them inline, the mobile drawer stacks them. */
function FilterControls({
  query,
  onChange,
}: {
  query: MarketQuery;
  onChange: (patch: Partial<MarketQuery>) => void;
}) {
  return (
    <>
      <FilterGroup
        format={(v) => statusLabel[v]}
        label={labels.filters.status}
        options={statusOptions}
        value={query.status}
        onChange={(status) => onChange({ status })}
      />
      <FilterGroup<KFilter>
        format={(v) => (v === "all" ? labels.filters.all : formatKLevel(Number(v)))}
        label={labels.filters.kLevel}
        options={kOptions}
        value={query.k}
        onChange={(k) => onChange({ k })}
      />
      <FilterGroup<DurationFilter>
        format={(v) => (v === "all" ? labels.filters.all : formatDuration(Number(v)))}
        label={labels.filters.duration}
        options={durationOptions}
        value={query.duration}
        onChange={(duration) => onChange({ duration })}
      />
      <ToggleButton
        className="md:self-end"
        isSelected={query.touched}
        size="lg"
        onChange={(touched) => onChange({ touched })}
      >
        {query.touched ? <Check aria-hidden className="size-4" /> : null}
        {labels.filters.touchedOnly}
      </ToggleButton>
      <SortSelect value={query.sort} onChange={(sort) => onChange({ sort })} />
    </>
  );
}

/**
 * The markets list's filter bar. All of it lives in the URL (`/app?q=…&status=…`), so a list can
 * be shared and the back button steps through the filters; typing in the search replaces the entry
 * instead of adding one per pause. `count` is how many markets match, for the line under the bar.
 * Below `md` the search stays and every other filter moves behind one "Filters" button.
 */
export function MarketFilters({ query, count }: { query: MarketQuery; count: number | null }) {
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const latest = useRef(query);
  latest.current = query;

  const go = (patch: Partial<MarketQuery>, how: "push" | "replace" = "push") => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    const search = serializeQuery(next);
    router[how](search ? `${appPath()}?${search}` : appPath(), { scroll: false });
  };
  const goRef = useRef(go);
  goRef.current = go;
  const commitSearch = useCallback((q: string) => goRef.current({ q }, "replace"), []);

  const clear = () => router.push(appPath(), { scroll: false });
  const set = secondaryCount(query);
  const filtered = isFiltered(query);

  return (
    <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-background px-4 py-3 sm:-mx-6 sm:px-6 md:static md:mx-0 md:p-0 md:[@media(min-height:56rem)]:sticky md:[@media(min-height:56rem)]:top-0 md:[@media(min-height:56rem)]:py-3">
      <div className="flex items-end gap-3 md:flex-wrap md:gap-x-6 md:gap-y-4">
        <div className="min-w-0 flex-1 md:flex-none">
          <SearchBox value={query.q} onCommit={commitSearch} />
        </div>
        <div className="hidden items-end gap-x-6 gap-y-4 md:contents">
          <FilterControls query={query} onChange={(patch) => go(patch)} />
        </div>
        <Button
          aria-label={labels.filters.filtersAria(set)}
          className="shrink-0 md:hidden"
          size="lg"
          variant="secondary"
          onPress={() => setDrawerOpen(true)}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          {labels.filters.filters}
          {set > 0 ? (
            <Chip color="accent" size="sm" variant="soft">
              <Chip.Label className="tabular-nums [.light_&]:text-foreground">{set}</Chip.Label>
            </Chip>
          ) : null}
        </Button>
      </div>

      <div className="flex min-h-11 items-center justify-between gap-4">
        <p className="text-sm text-muted tabular-nums [.light_&]:text-foreground" role="status">
          {count === null ? null : labels.filters.resultCount(count)}
        </p>
        {filtered ? (
          <Button size="lg" variant="tertiary" onPress={clear}>
            {labels.filters.clear}
          </Button>
        ) : null}
      </div>

      <Drawer.Backdrop isOpen={drawerOpen} onOpenChange={setDrawerOpen}>
        <Drawer.Content placement="bottom">
          <Drawer.Dialog>
            <Drawer.Handle />
            <Drawer.CloseTrigger />
            <Drawer.Header>
              <Drawer.Heading className="text-xl font-semibold">
                {labels.filters.filters}
              </Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body className="flex flex-col gap-6 text-foreground">
              <FilterControls query={query} onChange={(patch) => go(patch)} />
            </Drawer.Body>
            <Drawer.Footer>
              {filtered ? (
                <Button size="lg" variant="tertiary" onPress={clear}>
                  {labels.filters.clear}
                </Button>
              ) : null}
              <Button size="lg" slot="close" variant="primary">
                {count === null ? labels.filters.done : labels.filters.show(count)}
              </Button>
            </Drawer.Footer>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </div>
  );
}
