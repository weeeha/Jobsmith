import type { CSSProperties } from "react";

import type { Bar } from "@/lib/funnel/weekly";
import { cn } from "@/lib/utils";

/**
 * Upright columns, one per week or month, the count printed above each. The
 * first and last labels sit under the base line. `phoneLimit` keeps only the
 * last N columns below the md breakpoint.
 */
export function ColumnChart({ bars, label, phoneLimit, goal }: { bars: Bar[]; label: string; phoneLimit?: number; goal?: number | null }) {
  if (bars.length === 0) return null;
  const hasGoal = goal !== undefined && goal !== null;
  // With a goal the scale has to hold the goal line too, so heights come from the counts.
  const top = Math.max(hasGoal ? goal : 0, ...bars.map((bar) => bar.count));
  const height = (bar: Bar) => (hasGoal ? (top === 0 ? 0 : (bar.count / top) * 100) : Math.max(0, Math.min(100, bar.share)));
  const firstOnPhone = phoneLimit !== undefined && bars.length > phoneLimit ? bars[bars.length - phoneLimit] : bars[0];
  return (
    <div data-slot="column-chart" className="flex min-h-36 flex-1 flex-col gap-1.5">
      <ol aria-label={hasGoal ? `${label}, against a goal of ${goal} a week` : label} className="relative flex min-h-28 flex-1 items-end gap-1.5 border-b border-border">
        {bars.map((bar, index) => {
          const hiddenOnPhone = phoneLimit !== undefined && index < bars.length - phoneLimit;
          return (
            <li
              key={bar.key}
              className={cn(
                "flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 text-xs font-medium tabular-nums text-foreground",
                hiddenOnPhone && "max-md:hidden",
              )}
            >
              <span className="sr-only">{`${bar.label}: `}</span>
              {bar.count}
              <span
                aria-hidden
                data-slot="column"
                className={cn("block h-[var(--share)] w-full max-w-6 rounded-t-sm", hasGoal && bar.count < goal ? "bg-muted-foreground" : "bg-chart-1")}
                style={{ "--share": `${height(bar) * 0.8}%` } as CSSProperties}
              />
            </li>
          );
        })}
        {hasGoal ? (
          <li
            aria-hidden
            data-slot="goal-line"
            className="pointer-events-none absolute inset-x-0 bottom-[var(--at)] border-t-2 border-dashed border-foreground"
            style={{ "--at": `${(goal / top) * 80}%` } as CSSProperties}
          >
            <span className="absolute end-0 bottom-0.5 rounded-xs bg-card px-1 text-xs font-medium text-foreground">{`Goal ${goal}`}</span>
          </li>
        ) : null}
      </ol>
      <p aria-hidden className="flex justify-between text-xs text-muted-foreground">
        <span className="max-md:hidden">{bars[0].label}</span>
        <span className="md:hidden">{firstOnPhone.label}</span>
        <span>{bars[bars.length - 1].label}</span>
      </p>
    </div>
  );
}

export type Tone = "strong" | "quiet" | "open" | "second";
export type SplitPart = { key: string; label: string; count: number; tone: Tone };

// Fills that differ by more than hue: solid colour, solid grey, and an outline with no fill.
// "second" is a second colour for a fourth part; its place in the order and the legend tell it apart.
export const TONE_CLASS: Record<Tone, string> = {
  strong: "bg-chart-1",
  quiet: "bg-muted-foreground",
  open: "border border-muted-foreground",
  second: "bg-chart-4",
};

/** One bar cut into parts by count, with a legend that names each part and prints its number. */
export function SplitBar({ parts }: { parts: SplitPart[] }) {
  const shown = parts.filter((part) => part.count > 0);
  return (
    <div data-slot="split-bar" className="flex flex-col gap-3">
      <div aria-hidden className="flex h-4 gap-0.5">
        {shown.length === 0 ? (
          <span className="h-full flex-1 rounded-sm bg-chart-grid" />
        ) : (
          shown.map((part) => (
            <span key={part.key} className={cn("h-full basis-0 rounded-sm", TONE_CLASS[part.tone])} style={{ flexGrow: part.count }} />
          ))
        )}
      </div>
      <ul className="flex flex-col gap-1 text-xs">
        {parts.map((part) => (
          <li key={part.key} className="flex items-center gap-2">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-xs", TONE_CLASS[part.tone])} />
            <span className="min-w-0 flex-1 text-foreground">{part.label}</span>
            <span className="font-medium tabular-nums text-foreground">{part.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Short lines with a count at the end, split by hairlines. */
export function CountRows({ rows }: { rows: { key: string; label: string; count: number }[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border text-xs">
      {rows.map((row) => (
        <li key={row.key} className="flex items-baseline gap-3 py-1.5 first:pt-0 last:pb-0">
          <span className="min-w-0 flex-1 break-words text-foreground">{row.label}</span>
          <span className="font-medium tabular-nums text-foreground">{row.count}</span>
        </li>
      ))}
    </ul>
  );
}
