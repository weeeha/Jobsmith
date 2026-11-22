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
};

/**
 * Plain bars in one hue on a grid-colored track, the number printed beside each (foreground text on the track, so contrast never depends on the bar hue),
 * no legend. The width comes from a CSS variable so no arbitrary value is
 * needed. `phoneLimit` keeps only the last N rows below the md breakpoint.
 */
export function BarList({ rows, phoneLimit }: { rows: BarRow[]; phoneLimit?: number }) {
  return (
    <ul className="flex flex-col gap-2">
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
          </li>
        );
      })}
    </ul>
  );
}
