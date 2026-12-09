"use client";

import * as React from "react";
import { AppWindow, Maximize, PanelRight, type LucideIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DETAIL_MODES, DETAIL_MODE_LABELS, type DetailMode } from "@/lib/feed/detail-mode";
import { cn } from "@/lib/utils";

const ICONS: Record<DetailMode, LucideIcon> = {
  popup: AppWindow,
  overlay: PanelRight,
  fullscreen: Maximize,
};

/**
 * Three icon options for how a detail view opens (pop-up, side overlay, full screen): the chosen
 * one is a raised pill on a muted track. A radio group with one tab stop; the arrow keys move and
 * choose at once, wrapping at the ends, and Home and End jump to the first and last.
 */
export function DetailModeSwitcher({
  value,
  onChange,
  className,
}: {
  value: DetailMode;
  onChange: (mode: DetailMode) => void;
  className?: string;
}) {
  const refs = React.useRef<Record<DetailMode, HTMLButtonElement | null>>({ popup: null, overlay: null, fullscreen: null });

  function choose(mode: DetailMode) {
    onChange(mode);
    refs.current[mode]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const index = DETAIL_MODES.indexOf(value);
    const last = DETAIL_MODES.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    choose(DETAIL_MODES[next]!);
  }

  return (
    <div
      role="radiogroup"
      aria-label="Detail view mode"
      data-slot="detail-mode-switcher"
      onKeyDown={onKeyDown}
      className={cn("inline-flex flex-none items-center gap-0.5 rounded-lg bg-muted p-0.5", className)}
    >
      {DETAIL_MODES.map((mode) => {
        const Icon = ICONS[mode];
        const selected = mode === value;
        return (
          <Tooltip key={mode}>
            <TooltipTrigger
              render={
                <button
                  ref={(node) => {
                    refs.current[mode] = node;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={DETAIL_MODE_LABELS[mode]}
                  tabIndex={selected ? 0 : -1}
                  data-mode={mode}
                  onClick={() => choose(mode)}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-md outline-none transition-[background-color,color,box-shadow] duration-fast ease-standard focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none [&_svg]:size-4",
                    selected
                      ? "bg-background text-foreground shadow-card"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                />
              }
            >
              <Icon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="bottom">{DETAIL_MODE_LABELS[mode]}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
