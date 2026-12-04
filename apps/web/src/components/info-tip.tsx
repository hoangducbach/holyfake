"use client";

import { Button, Tooltip } from "@heroui/react";
import { Info } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A definition behind an info button. Opens on hover and on keyboard focus. Only for things a
 * person can act without (MASTER.md 5.6), since a touch screen has neither.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip delay={300}>
      <Tooltip.Trigger>
        <Button aria-label={label} isIconOnly size="lg" variant="ghost">
          <Info aria-hidden className="size-4 text-muted" />
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-xs" showArrow>
        <Tooltip.Arrow />
        {children}
      </Tooltip.Content>
    </Tooltip>
  );
}
