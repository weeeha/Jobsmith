import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

export type BarRow = {
  key: string;
  label: string;
  /** The number printed on the bar, already formatted. */
  value: string;
  /** Whole percent of the track the bar fills. */
  share: number;
  /** Small text under the label, such as a conversion. */
  note?: string;
  /** A reading at the end of the row, such as the share that moved on: a bold figure, then quieter words. */
  trail?: { figure?: string; text: string; marked?: string };
};

/**
 * Plain bars in one hue on a grid-colored track, the number printed beside each (foreground text on the track, so contrast never depends on the bar hue),
 * no legend. The width comes from a CSS variable so no arbitrary value is
 * needed. `phoneLimit` keeps only the last N rows below the md breakpoint.
 */
// The end column keeps one width so the tracks line up row to row.
const TRAIL_CLASS = "w-16 shrink-0 text-right text-xs whitespace-nowrap tabular-nums md:w-28";

export function BarList({ rows, phoneLimit, headers }: { rows: BarRow[]; phoneLimit?: number; headers?: [string, string, string] }) {
  const trailing = rows.some((row) => row.trail);
  return (
    <ul className="flex flex-col gap-2">
      {headers ? (
        <li aria-hidden data-slot="bar-headers" className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="w-28 shrink-0 md:w-40">{headers[0]}</span>
          <span className="min-w-0 flex-1">{headers[1]}</span>
          {trailing ? <span className={TRAIL_CLASS}>{headers[2]}</span> : null}
        </li>
      ) : null}
      {rows.map((row, index) => {
        const hiddenOnPhone = phoneLimit !== undefined && index < rows.length - phoneLimit;
        const share = Math.max(0, Math.min(100, row.share));
        return (
          <li
            key={row.key}
            data-slot="bar-row"
            className={cn("flex items-center gap-3 text-sm", hiddenOnPhone && "max-md:hidden")}
          >
            <span className="w-28 shrink-0 break-words text-foreground md:w-40">
              {row.label}
              {row.note ? <span className="block text-xs text-muted-foreground">{row.note}</span> : null}
            </span>
            <span data-slot="bar-track" className="flex h-6 min-w-0 flex-1 items-center gap-2 rounded-sm bg-chart-grid pe-2">
              <span
                data-slot="bar"
                className="h-full min-w-0 w-[var(--share)] rounded-sm bg-chart-1"
                style={{ "--share": `${share}%` } as CSSProperties}
              />
              <span data-slot="bar-value" className="whitespace-nowrap text-xs font-medium tabular-nums text-foreground">
                {row.value}
              </span>
            </span>
            {trailing ? (
              <span data-slot="bar-trail" className={cn(TRAIL_CLASS, "text-foreground")}>
                {row.trail?.figure ? (
                  <span className={cn("font-semibold", row.trail.marked && "underline decoration-2 underline-offset-4")}>{row.trail.figure}</span>
                ) : null}
                {row.trail ? (
                  <span
                    className={cn(
                      row.trail.figure ? "ms-1.5 text-muted-foreground max-md:hidden" : "text-muted-foreground",
                      !row.trail.figure && row.trail.marked && "font-semibold text-foreground underline decoration-2 underline-offset-4",
                    )}
                  >
                    {row.trail.text}
                  </span>
                ) : null}
                {row.trail?.marked ? <span className="sr-only">{`, ${row.trail.marked}`}</span> : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
