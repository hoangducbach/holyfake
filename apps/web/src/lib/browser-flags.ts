"use client";

import { useSyncExternalStore } from "react";

function subscribeTo(events: string[], target: () => EventTarget) {
  return (onChange: () => void) => {
    const t = target();
    for (const e of events) t.addEventListener(e, onChange);
    return () => {
      for (const e of events) t.removeEventListener(e, onChange);
    };
  };
}

const subscribeVisible = subscribeTo(["visibilitychange"], () => document);
const subscribeOnline = subscribeTo(["online", "offline"], () => window);

/** False on the server and during hydration, so a stream never opens before the page is up. */
function useBrowserFlag(subscribe: (cb: () => void) => () => void, read: () => boolean) {
  return useSyncExternalStore(subscribe, read, () => false);
}

/** True while the tab is visible and the browser is online: the only time a stream may be open. */
export function useStreamAllowed(): boolean {
  const visible = useBrowserFlag(subscribeVisible, () => document.visibilityState === "visible");
  const online = useBrowserFlag(subscribeOnline, () => navigator.onLine);
  return visible && online;
}
