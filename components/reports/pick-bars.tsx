import type { CSSProperties } from "react";
import Link from "next/link";

import { TONE_CLASS, type Tone } from "@/components/reports/charts";
import { cn } from "@/lib/utils";

export type PickRow = {
  key: string;
  label: string;
  /** Small text under the label. */
  note?: string;
  /** The number printed on the bar, already formatted. */
  value: string;
  /** Whole percent of the track the bar fills. */
  share: number;
  href: string;
  /** Cuts the bar into parts by count, such as one per source. */
  parts?: { key: string; count: number; tone: Tone }[];
};

/**
 * Bars that are also the control: each row is a link that picks its stage.
 * The picked row is marked with `aria-current`, a fill and an inset ring, so
 * nothing moves when the pick changes.
 */
export function PickBars({ label, rows, current }: { label: string; rows: PickRow[]; current: string }) {
  return (
    <nav aria-label={label}>
      <ul className="-mx-2 flex flex-col gap-0.5">
        {rows.map((row) => (
          <li key={row.key}>
            <Link
              href={row.href}
              scroll={false}
              aria-current={row.key === current ? "true" : undefined}
              className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none transition-colors duration-base ease-standard hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-surface-fill aria-[current=true]:ring-1 aria-[current=true]:ring-border aria-[current=true]:ring-inset"
            >
              <span className="w-28 shrink-0 break-words text-foreground md:w-40">
                {row.label}
                {row.note ? <span className="block text-xs text-muted-foreground">{row.note}</span> : null}
              </span>
              <span className="flex h-6 min-w-0 flex-1 items-center gap-2 rounded-sm bg-chart-grid pe-2">
                {row.parts ? (
                  <span
                    aria-hidden
                    data-slot="bar-parts"
                    className="flex h-full min-w-0 w-[var(--share)] gap-0.5"
                    style={{ "--share": `${Math.max(0, Math.min(100, row.share))}%` } as CSSProperties}
                  >
                    {row.parts
                      .filter((part) => part.count > 0)
                      .map((part) => (
                        <span key={part.key} className={cn("h-full basis-0 rounded-sm", TONE_CLASS[part.tone])} style={{ flexGrow: part.count }} />
                      ))}
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="h-full min-w-0 w-[var(--share)] rounded-sm bg-chart-1"
                    style={{ "--share": `${Math.max(0, Math.min(100, row.share))}%` } as CSSProperties}
                  />
                )}
                <span className="whitespace-nowrap text-xs font-medium tabular-nums text-foreground">{row.value}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
