"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";

import type { DetailMode } from "@/lib/feed/detail-mode";
import { cn } from "@/lib/utils";

const FRAME: Record<Exclude<DetailMode, "fullscreen">, string> = {
  // Centred over a dim backdrop. Size changes are not animated (layout animation), only the enter and exit.
  popup:
    "fixed inset-0 m-auto h-[min(90dvh,890px)] w-[min(1200px,calc(100vw-48px))] rounded-card transition-[opacity,translate] motion-reduce:transition-none",
  // Docked right, 12px off the edges, leaving the list usable beside it.
  overlay:
    "fixed top-3 right-3 bottom-3 w-[clamp(520px,55vw,820px)] max-w-[calc(100vw-24px)] rounded-card transition-[opacity,translate] motion-reduce:transition-none",
};

// Below md every mode is the full-height sheet the panel always was on a phone.
const SHEET = "max-md:inset-0 max-md:m-0 max-md:h-full max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0";

/**
 * A detail view as a pop-up or a side overlay, with one header and body for both. The pop-up is
 * modal: a dim backdrop, focus kept inside, the page behind inert, a click outside closes it. The
 * side overlay is not: no backdrop, no scroll lock, the page behind stays clickable, and only the
 * close button or Escape closes it. On a phone both are the full-height sheet (modal).
 *
 * Full screen is a page of its own, not this frame; see `DetailPage`.
 */
export function DetailFrame({
  mode,
  phone,
  onClose,
  labelledBy,
  children,
}: {
  mode: Exclude<DetailMode, "fullscreen">;
  phone: boolean;
  onClose: () => void;
  /** Id of the heading that names the view. */
  labelledBy: string;
  children: React.ReactNode;
}) {
  const modal = phone || mode === "popup";
  return (
    <Dialog.Root open modal={modal} disablePointerDismissal={!modal} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        {modal ? (
          <Dialog.Backdrop
            data-slot="detail-frame-scrim"
            className="fixed inset-0 z-50 bg-surface-scrim transition-opacity duration-base ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0"
          />
        ) : null}
        <Dialog.Popup
          data-slot="detail-frame"
          data-mode={mode}
          aria-modal={modal ? "true" : undefined}
          aria-labelledby={labelledBy}
          className={cn(
            "z-50 flex flex-col overflow-hidden border bg-popover text-sm text-popover-foreground shadow-overlay outline-none",
            "duration-base ease-enter data-ending-style:translate-y-1 data-ending-style:opacity-0 data-starting-style:translate-y-1 data-starting-style:opacity-0",
            FRAME[mode],
            SHEET,
          )}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Full screen: the detail fills the app's content area on its own URL. The page scrolls as any
 * other page does; give the header `sticky top-0` so the controls stay in reach. `pageTitle` is the
 * page's h1 for screen readers (the list it came from), so the detail keeps the heading levels it
 * has in a panel: its title an h2, its sections h3.
 */
export function DetailPage({
  labelledBy,
  pageTitle,
  children,
}: {
  labelledBy: string;
  pageTitle: string;
  children: React.ReactNode;
}) {
  return (
    <article
      data-slot="detail-page"
      data-mode="fullscreen"
      aria-labelledby={labelledBy}
      className="flex flex-1 flex-col text-sm"
    >
      <h1 className="sr-only">{pageTitle}</h1>
      {children}
    </article>
  );
}
