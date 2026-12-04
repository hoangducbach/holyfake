"use client";

import { Switch, useIsHydrated } from "@heroui/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { labels } from "@/data/labels";

/** Dark by default; next-themes keeps the choice in localStorage across reloads. */
export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useIsHydrated();
  const isDark = !hydrated || resolvedTheme !== "light";

  return (
    <Switch
      // Hidden, not absent, until the stored theme is known: no flash of the wrong state.
      className={`min-h-11 justify-center ${hydrated ? "" : "invisible"}`}
      isSelected={isDark}
      onChange={(on) => setTheme(on ? "dark" : "light")}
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
