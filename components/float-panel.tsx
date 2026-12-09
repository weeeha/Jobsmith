"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The floating side panel from the look-and-feel draft (the Feed's job panel
 * and the company profile): a rounded panel 12px off the right edge over a
 * scrim, with a header (back, a short label, actions, close), a scrolling
 * body and an optional section list down its right side. On a phone it
 * covers the screen (the float-panel utility in app/globals.css).
 *
 * Built on Base UI's Dialog, so it is modal: focus moves into the panel and
 * stays there, Escape and a click on the scrim close it, the page behind
 * does not scroll, and focus goes back to what opened it on close.
 *
 * Name the panel with `labelledBy`, the id of a heading inside the body.
 */
export function FloatPanel({
  open,
  onOpenChange,
  labelledBy,
  initialFocus,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Id of the heading that names the panel (aria-labelledby). */
  labelledBy: string;
  /** Element to focus when the panel opens; Base UI's default is the first tabbable one. */
  initialFocus?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop
          data-slot="float-panel-scrim"
          className="fixed inset-0 z-50 bg-surface-scrim transition-opacity duration-base ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0"
        />
        <Dialog.Popup
          data-slot="float-panel"
          // Base UI hides the rest of the page from assistive tech but does not
          // set aria-modal; the panel is always modal, so it says so.
          aria-modal="true"
          aria-labelledby={labelledBy}
          initialFocus={initialFocus}
          className={cn(
            "float-panel z-50 flex flex-col overflow-hidden border bg-popover text-sm text-popover-foreground shadow-overlay outline-none",
            "transition duration-base ease-enter data-ending-style:translate-y-1 data-ending-style:opacity-0 data-starting-style:translate-y-1 data-starting-style:opacity-0",
            className,
          )}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * The panel's top row: a back button, a short label ("Job 2 of 7",
 * "Company"), optional actions and an optional close button. Back closes the
 * panel unless `onBack` is given, for a panel opened from another panel that
 * should return to it instead.
 */
export function FloatPanelHeader({
  backLabel,
  onBack,
  label,
  actions,
  closeLabel,
  className,
}: {
  /** Accessible name of the back button, saying where it goes ("Back to the feed"). */
  backLabel: string;
  onBack?: () => void;
  label?: React.ReactNode;
  actions?: React.ReactNode;
  /** Shows a close button with this accessible name; leave out when back already closes. */
  closeLabel?: string;
  className?: string;
}) {
  const back = (
    <Button variant="ghost" size="icon" aria-label={backLabel} onClick={onBack}>
      <ArrowLeft aria-hidden="true" />
    </Button>
  );
  return (
    <div data-slot="float-panel-header" className={cn("flex flex-none items-center gap-1 border-b px-4 py-3", className)}>
      {onBack ? back : <Dialog.Close render={back} />}
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{label}</span>
      {actions}
      {closeLabel ? (
        <Dialog.Close
          render={
            <Button variant="ghost" size="icon" aria-label={closeLabel}>
              <X aria-hidden="true" />
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

export interface FloatPanelNavItem {
  id: string;
  label: string;
  count?: number;
  /** Draws a dot named "Needs attention" before the label. */
  attention?: boolean;
}

/**
 * The panel body: a scrolling content region and, when `nav` is given, the
 * section list beside it (right on a wide screen, a strip above the content
 * on a phone).
 */
export function FloatPanelBody({
  id,
  label,
  nav,
  className,
  children,
}: {
  /** Id of the content region; the section list's buttons point at it. */
  id: string;
  /** Accessible name of the content region, the current section's name when there is a list. */
  label: string;
  nav?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="float-panel-body" className="flex min-h-0 flex-1 max-sm:flex-col">
      <div
        id={id}
        role="region"
        aria-label={label}
        tabIndex={-1}
        className={cn("min-h-0 min-w-0 flex-1 overflow-auto p-6 outline-none max-sm:p-4", className)}
      >
        {children}
      </div>
      {nav}
    </div>
  );
}

/**
 * The section list. Each item is a button that shows its section in the
 * content region (`controls`), with an optional count and attention dot.
 */
export function FloatPanelNav({
  label,
  controls,
  items,
  current,
  onSelect,
}: {
  /** Accessible name of the list ("Company sections"). */
  label: string;
  /** Id of the content region the items show. */
  controls: string;
  items: FloatPanelNavItem[];
  current: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav
      aria-label={label}
      data-slot="float-panel-nav"
      className="flex w-50 flex-none flex-col gap-0.5 border-l px-2 py-3 max-sm:order-first max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:border-b max-sm:border-l-0"
    >
      {items.map((item) => {
        const selected = item.id === current;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={selected ? "true" : undefined}
            aria-controls={controls}
            onClick={() => onSelect(item.id)}
            className={cn(
              "flex min-h-9 flex-none items-center gap-2 rounded-lg px-2.5 text-start text-sm font-medium whitespace-nowrap transition duration-fast ease-standard outline-none active:translate-y-px motion-reduce:active:translate-y-0 focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
              selected
                ? "bg-surface-secondary text-foreground"
                : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
            )}
          >
            {item.attention ? (
              <span role="img" aria-label="Needs attention" className="size-1.5 flex-none rounded-full bg-status-action" />
            ) : null}
            {item.label}
            {item.count !== undefined ? (
              <span className="ms-auto ps-2 font-normal text-text-tertiary tabular-nums">{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
