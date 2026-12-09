"use client";

import * as React from "react";

/**
 * How the Feed opens a job: a centred pop-up, a side overlay docked right with the list still
 * usable behind it, or the whole content area on its own URL. The choice is remembered in this
 * browser and used for the next job opened.
 */
export type DetailMode = "popup" | "overlay" | "fullscreen";

export const DETAIL_MODES: readonly DetailMode[] = ["popup", "overlay", "fullscreen"];
export const DETAIL_MODE_DEFAULT: DetailMode = "overlay";
export const DETAIL_MODE_KEY = "jobsmith-detail-mode";

export const DETAIL_MODE_LABELS: Record<DetailMode, string> = {
  popup: "Pop-up",
  overlay: "Side overlay",
  fullscreen: "Full screen",
};

// Same-tab writes do not fire "storage", so this event tells the other subscribers.
const CHANGE_EVENT = "jobsmith-detail-mode-change";

export function isDetailMode(value: unknown): value is DetailMode {
  return typeof value === "string" && (DETAIL_MODES as readonly string[]).includes(value);
}

export function readDetailMode(): DetailMode {
  try {
    const stored = window.localStorage.getItem(DETAIL_MODE_KEY);
    return isDetailMode(stored) ? stored : DETAIL_MODE_DEFAULT;
  } catch {
    return DETAIL_MODE_DEFAULT;
  }
}

export function writeDetailMode(mode: DetailMode): void {
  try {
    window.localStorage.setItem(DETAIL_MODE_KEY, mode);
  } catch {
    // Private mode or a full quota: the choice still applies to this page.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === DETAIL_MODE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** The remembered mode; the server and the first client render use the default. */
export function useDetailMode(): [DetailMode, (mode: DetailMode) => void] {
  const mode = React.useSyncExternalStore(subscribe, readDetailMode, () => DETAIL_MODE_DEFAULT);
  return [mode, writeDetailMode];
}

// The body's scroll position, carried across a switch that changes the URL (to or from full screen).
const SCROLL_KEY = "jobsmith-detail-scroll";

export function saveDetailScroll(itemId: string, top: number): void {
  try {
    window.sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ itemId, top }));
  } catch {
    // Not worth failing a switch over.
  }
}

/** The saved position for this item, if the last switch saved one. */
export function readDetailScroll(itemId: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(SCROLL_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { itemId?: unknown; top?: unknown };
    return saved.itemId === itemId && typeof saved.top === "number" ? saved.top : null;
  } catch {
    return null;
  }
}

/** Forgets the saved position once it has been put back. */
export function clearDetailScroll(): void {
  try {
    window.sessionStorage.removeItem(SCROLL_KEY);
  } catch {
    // Nothing to clear.
  }
}
