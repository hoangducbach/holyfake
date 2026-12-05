"use client";

import { Button, Tooltip } from "@heroui/react";
import { Info } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

/** A touch-opened tip closes by itself after this long. */
const TOUCH_CLOSE_MS = 6_000;

/**
 * A definition behind an info button. It opens when the pointer rests on the button or when the
 * button gets keyboard focus, after a short delay, and closes on leave, blur or Escape. The
 * library's tooltip does not open on touch, so a touch press opens it too (closing on a press
 * outside, or after a few seconds). Only for things a person can act without (MASTER.md 5.6).
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [byTouch, setByTouch] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen || !byTouch) return;
    const timer = setTimeout(() => setOpen(false), TOUCH_CLOSE_MS);
    const away = (e: PointerEvent) => {
      if (!trigger.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", away);
    };
  }, [isOpen, byTouch]);

  return (
    <Tooltip
      closeDelay={100}
      delay={300}
      isOpen={isOpen}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) setByTouch(false);
      }}
    >
      <Button
        ref={trigger}
        aria-label={label}
        isIconOnly
        size="lg"
        variant="ghost"
        onPress={(e) => {
          if (e.pointerType !== "touch") return;
          setByTouch(true);
          setOpen(true);
        }}
      >
        <Info aria-hidden className="size-4 text-muted" />
      </Button>
      <Tooltip.Content className="max-w-xs" placement="top">
        <p className="text-sm">{children}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}
