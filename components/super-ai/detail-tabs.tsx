"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface DetailTabItem {
  id: string;
  label: string;
  /** Shown as a badge and folded into the accessible name. */
  count?: number;
  /** Draws a dot before the label and adds "needs attention" to the accessible name. */
  attention?: boolean;
}

export interface DetailTabsProps {
  items: DetailTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  /** Id of the panel the tabs switch (aria-controls on each tab). */
  controls?: string;
  className?: string;
  /**
   * "underline" (default) slides a bar under the selected tab. "boxed" draws the tabs as one
   * rounded bordered strip and fills the selected one (the Feed's view tabs).
   */
  variant?: "underline" | "boxed";
}

/* ─────────────────────────────────────────────────────────────────────────────
   DetailTabs — one tablist serving both tab levels.

   Level 1 switches panes when the container is too narrow for two columns;
   level 2 switches channels inside the conversation. They are the same control,
   so they are the same component — a second implementation would drift.

   Roving tabindex, matching ViewSwitcher and ModeSwitcher, so the shell has one
   keyboard idiom rather than a third.
   ─────────────────────────────────────────────────────────────────────────── */
export function DetailTabs({ items, activeId, onSelect, ariaLabel, controls, className, variant = "underline" }: DetailTabsProps) {
  const boxed = variant === "boxed";
  const listRef = useRef<HTMLDivElement>(null);
  // The underline is one bar that slides to the selected tab (transform
  // only). Until it has been measured, the selected tab draws its own
  // border, so the page never shows a tab with no marker.
  const [bar, setBar] = useState<{ x: number; y: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || boxed) return;
    const measure = () => {
      const tab = list.querySelector<HTMLElement>(`[data-tab="${activeId}"]`);
      if (!tab) return;
      setBar({ x: tab.offsetLeft, y: tab.offsetTop + tab.offsetHeight - 2, width: tab.offsetWidth });
    };
    measure();
    // Tab widths change when the web font arrives; the list may not.
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeId, items, boxed]);

  function onKeyDown(event: React.KeyboardEvent) {
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const index = items.findIndex((item) => item.id === activeId);
    const next = items[(index + delta + items.length) % items.length];
    onSelect(next.id);
    requestAnimationFrame(() => {
      listRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${next.id}"]`)?.focus();
    });
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      data-slot="detail-tabs"
      data-variant={variant}
      onKeyDown={onKeyDown}
      className={cn(
        boxed
          ? "relative inline-flex max-w-full shrink-0 items-stretch gap-0.5 self-start rounded-lg border bg-card p-0.5 [scrollbar-width:none]"
          : "relative flex shrink-0 items-center gap-x-6 border-b",
        className,
      )}
    >
      {bar && !boxed ? (
        <span
          aria-hidden="true"
          data-slot="detail-tabs-indicator"
          className="bg-primary pointer-events-none absolute top-0 left-0 h-0.5 w-px origin-left rounded-t-sm transition-transform duration-base ease-standard"
          style={{ transform: `translate(${bar.x}px, ${bar.y}px) scaleX(${bar.width})` }}
        />
      ) : null}
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab={item.id}
            aria-selected={selected}
            // The count belongs in the name: a coloured badge is invisible to a
            // screen reader, and "Activity" alone hides that there are three.
            aria-label={[item.label, item.count, item.attention ? "needs attention" : undefined].filter((part) => part !== undefined).join(", ")}
            aria-controls={controls}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(item.id)}
            className={cn(
              boxed
                ? cn(
                    "focus-visible:ring-ring inline-flex h-7 flex-none items-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,translate] duration-fast ease-standard motion-safe:active:translate-y-px focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                    selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )
                : "",
              !boxed && "focus-visible:ring-ring -mb-px inline-flex h-10 items-center border-b-2 text-sm font-medium whitespace-nowrap transition-[color,border-color,translate] duration-base ease-standard motion-safe:active:translate-y-px focus-visible:ring-2 focus-visible:outline-none",
              !boxed &&
                (selected
                  ? cn("text-foreground", bar ? "border-transparent" : "border-primary")
                  : "text-muted-foreground hover:text-foreground border-transparent"),
            )}
          >
            {item.attention ? <span aria-hidden="true" data-slot="detail-tabs-attention" className="me-1.5 size-1.5 flex-none rounded-full bg-status-action" /> : null}
            <span>{item.label}</span>
            {item.count === undefined ? null : (
              <span
                className={cn(
                  "ms-1.5 text-xs font-normal tabular-nums",
                  boxed && selected ? "text-primary-foreground/80" : selected ? "text-muted-foreground" : "text-text-tertiary",
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
