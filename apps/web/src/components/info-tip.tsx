"use client";

import { Button, Popover } from "@heroui/react";
import { Info } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A definition behind an info button. Opens on press (tap, click, Enter or Space), so it works on a
 * touch screen, where a tooltip never opens; Escape or a press outside closes it. Only for things
 * a person can act without (MASTER.md 5.6).
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <Button aria-label={label} isIconOnly size="lg" variant="ghost">
        <Info aria-hidden className="size-4 text-muted" />
      </Button>
      <Popover.Content className="max-w-xs">
        <Popover.Dialog aria-label={label}>
          <Popover.Arrow />
          <p className="text-sm">{children}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
