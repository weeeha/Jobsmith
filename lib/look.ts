import * as React from "react";

/**
 * The look a person picks in the account menu, next to the theme: how dense
 * the app is (Compact, the original look, or Spacious: bigger type and more
 * room) and which accent paints the filled buttons, the current stage and the
 * selected tab. Kept per device in localStorage, the way next-themes keeps
 * the theme, and written to <html> as data-density and data-accent, which
 * app/globals.css reads.
 *
 * LOOK_SCRIPT runs inline before the first paint (see app/layout.tsx), so a
 * saved look never flashes the default first.
 */

export const DENSITIES = ["compact", "spacious"] as const;
export const ACCENTS = ["black", "orange", "blue"] as const;

export type Density = (typeof DENSITIES)[number];
export type Accent = (typeof ACCENTS)[number];
export interface Look {
  density: Density;
  accent: Accent;
}

export const LOOK_STORAGE_KEY = "jobsmith-look";
export const DEFAULT_LOOK: Look = { density: "compact", accent: "black" };

function isDensity(value: unknown): value is Density {
  return typeof value === "string" && (DENSITIES as readonly string[]).includes(value);
}

function isAccent(value: unknown): value is Accent {
  return typeof value === "string" && (ACCENTS as readonly string[]).includes(value);
}

/** Reads a stored look. Anything missing, unknown or unreadable falls back to the default, field by field. */
export function parseLook(raw: string | null): Look {
  if (!raw) return DEFAULT_LOOK;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_LOOK;
  }
  if (!parsed || typeof parsed !== "object") return DEFAULT_LOOK;
  const { density, accent } = parsed as Record<string, unknown>;
  return {
    density: isDensity(density) ? density : DEFAULT_LOOK.density,
    accent: isAccent(accent) ? accent : DEFAULT_LOOK.accent,
  };
}

export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  root.dataset.density = look.density;
  root.dataset.accent = look.accent;
}

/**
 * The same parse as parseLook, as a self-contained string for an inline
 * <script>. It cannot import anything, so the storage key, the allowed values
 * and the default are written in as a fixed literal (no values are spliced
 * into it). tests/unit/look.test.ts checks that they match the constants
 * above. A storage failure (private mode, a blocked cookie jar) leaves the
 * default.
 */
export const LOOK_SCRIPT =
  '(function(){var d={density:"compact",accent:"black"},l=d;try{var p=JSON.parse(localStorage.getItem("jobsmith-look")||"null")||{};l={density:["compact","spacious"].indexOf(p.density)>-1?p.density:d.density,accent:["black","orange","blue"].indexOf(p.accent)>-1?p.accent:d.accent}}catch(e){}var r=document.documentElement;r.setAttribute("data-density",l.density);r.setAttribute("data-accent",l.accent)})()';

// One store for every useLook in the tab. The snapshot is cached by the raw
// stored string, so useSyncExternalStore gets the same object until the
// stored value changes.
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedLook: Look = DEFAULT_LOOK;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(LOOK_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getSnapshot(): Look {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedLook = parseLook(raw);
  }
  return cachedLook;
}

function getServerSnapshot(): Look {
  return DEFAULT_LOOK;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed the look: repaint this one too.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== LOOK_STORAGE_KEY) return;
    applyLook(getSnapshot());
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setLook(change: Partial<Look>): void {
  const next = parseLook(JSON.stringify({ ...getSnapshot(), ...change }));
  const raw = JSON.stringify(next);
  try {
    window.localStorage.setItem(LOOK_STORAGE_KEY, raw);
  } catch {
    // Storage refused: the look still changes for this page view.
  }
  cachedRaw = raw;
  cachedLook = next;
  applyLook(next);
  listeners.forEach((listener) => listener());
}

export function useLook(): Look {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
