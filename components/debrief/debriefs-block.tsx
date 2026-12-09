import Link from "next/link";

import { LocalTime } from "@/components/local-time";
import { buttonVariants } from "@/components/ui/button";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import type { DebriefBlockRow } from "@/lib/debrief/list";
import { cn } from "@/lib/utils";

const B = DEBRIEF_COPY.block;

function status(row: DebriefBlockRow): React.ReactNode {
  if (row.state === "none") return B.noDebrief;
  if (row.state === "pending") return <span className="font-medium text-foreground">{B.toReview(row.toReview)}</span>;
  if (row.state === "applied" && row.appliedAt) {
    return (
      <>
        {B.applied} <LocalTime value={row.appliedAt} />
      </>
    );
  }
  return row.toReview > 0 ? B.toReview(row.toReview) : B.reviewed;
}

function action(row: DebriefBlockRow, slug: string): { href: string; label: string; primary: boolean } {
  if (row.latestDebriefId === null) {
    return { href: `/jobs/${slug}/debrief/new?stage=${row.stageId}`, label: B.debrief, primary: true };
  }
  const href = `/jobs/${slug}/debrief/${row.latestDebriefId}`;
  return row.state === "pending" ? { href, label: B.review, primary: true } : { href, label: B.open, primary: false };
}

// One row per interview that happened: write its debrief, review it, or open it.
export function DebriefsBlock(props: { slug: string; rows: DebriefBlockRow[] }): React.ReactElement | null {
  if (props.rows.length === 0) return null;
  return (
    <section aria-labelledby="debriefs-title" className="flex flex-col gap-2">
      <h2 id="debriefs-title" className="text-base font-medium text-foreground">
        {B.title}
      </h2>
      <p className="text-sm text-muted-foreground">{B.intro}</p>
      <ul className="rounded-lg border border-border">
        {props.rows.map((row) => {
          const next = action(row, props.slug);
          return (
            <li
              key={row.stageId}
              className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
                <span className="text-sm font-medium text-foreground sm:w-44 sm:shrink-0">{row.stageLabel}</span>
                <span className="text-sm text-muted-foreground sm:w-32 sm:shrink-0">
                  {row.scheduledAt ? <LocalTime value={row.scheduledAt} /> : null}
                </span>
                <span className="text-sm text-muted-foreground">{status(row)}</span>
              </div>
              <Link
                href={next.href}
                aria-label={`${next.label}: ${row.stageLabel}`}
                className={cn(buttonVariants({ variant: next.primary ? "default" : "outline", size: "sm" }), "self-start sm:self-auto")}
              >
                {next.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
