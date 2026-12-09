import Link from "next/link";

import type { FunnelTiles as FunnelTilesData } from "@/lib/funnel/report";
import type { FunnelWindow } from "@/lib/funnel/types";
import type { StageKind } from "@/lib/pipeline/kinds";
import { reportHref } from "@/lib/reports/ids";

/**
 * The four headline numbers. Each opens the stage report with its stage
 * picked, so the jobs behind the number are one click away. The response rate
 * has its own card, "Who replied".
 */
export function FunnelTiles({ tiles, window }: { tiles: FunnelTilesData; window: FunnelWindow }) {
  const items: { label: string; value: number; stage: StageKind }[] = [
    { label: "Jobs", value: tiles.jobs, stage: "saved" },
    { label: "Applied", value: tiles.applied, stage: "applied" },
    { label: "Interviews", value: tiles.interviews, stage: "recruiter_screen" },
    { label: "Offers", value: tiles.offers, stage: "offer" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          data-slot="funnel-tile"
          className="relative min-w-0 well p-4 transition-colors duration-base ease-standard hover:bg-surface-hover has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <dt className="text-xs font-medium text-muted-foreground">
            <Link
              href={reportHref("stages", window, item.stage === "applied" ? {} : { stage: item.stage })}
              aria-label={`${item.label}: ${item.value}. See the jobs.`}
              className="outline-none after:absolute after:inset-0"
            >
              {item.label}
            </Link>
          </dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
