"use client";

import { Switch, useIsHydrated } from "@heroui/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { flushSync } from "react-dom";
import { labels } from "@/data/labels";

/** Dark by default; next-themes keeps the choice in localStorage across reloads. */
export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useIsHydrated();
  const isDark = !hydrated || resolvedTheme !== "light";

  // The page cross-fades between themes (globals.css times it), so the switch reads as one change,
  // not a flicker of colours. Reduced motion, or a browser without view transitions: instant.
  const change = (on: boolean) => {
    const apply = () => flushSync(() => setTheme(on ? "dark" : "light"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !document.startViewTransition) apply();
    else document.startViewTransition(apply);
  };

  return (
    <Switch
      // Hidden, not absent, until the stored theme is known: no flash of the wrong state.
      className={`min-h-11 justify-center ${hydrated ? "" : "invisible"}`}
      isSelected={isDark}
      onChange={change}
    >
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb>
            <Switch.Icon>
              {isDark ? (
                <Moon aria-hidden className="size-3" />
              ) : (
                <Sun aria-hidden className="size-3" />
              )}
            </Switch.Icon>
          </Switch.Thumb>
        </Switch.Control>
        <span className="sr-only text-sm sm:not-sr-only">{labels.shell.darkMode}</span>
      </Switch.Content>
    </Switch>
  );
}
