"use client";

import { Label, ListBox, Select } from "@heroui/react";
import { docsLabels, docsSections } from "@/data/docs-labels";

/** Wide screens: the section list stays in view while the page scrolls. */
export function SideNav() {
  return (
    <nav
      aria-label={docsLabels.navLabel}
      className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] w-48 shrink-0 self-start overflow-y-auto lg:block"
    >
      <p className="mb-2 px-3 text-sm font-medium text-muted [.light_&]:text-foreground">
        {docsLabels.navLabel}
      </p>
      <ol className="flex flex-col gap-1">
        {docsSections.map((s, i) => (
          <li key={s.id}>
            <a
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-foreground hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
              href={`#${s.id}`}
            >
              <span className="w-4 text-sm tabular-nums text-muted [.light_&]:text-foreground">
                {i + 1}
              </span>
              {s.nav}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Narrow screens: one compact menu that jumps to a section. */
export function JumpMenu() {
  return (
    <div className="lg:hidden">
      <Select
        className="w-full"
        onSelectionChange={(key) => {
          if (typeof key !== "string") return;
          window.location.hash = key;
        }}
        placeholder={docsLabels.jumpLabel}
      >
        <Label className="sr-only">{docsLabels.jumpLabel}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            {docsSections.map((s, i) => (
              <ListBox.Item id={s.id} key={s.id} textValue={s.title}>
                {`${i + 1}. ${s.nav}`}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}
