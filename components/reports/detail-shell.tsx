import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { WindowToggle } from "@/components/funnel/window-toggle";
import type { FunnelWindow } from "@/lib/funnel/types";
import { type ReportId, reportsHref } from "@/lib/reports/ids";

/** The top of every report page: the way back, the title, one line on how to read it, and the controls. */
export function DetailShell({
  id,
  window,
  searchEnabled,
  title,
  lede,
  query,
  switches,
  children,
}: {
  id: ReportId;
  window: FunnelWindow;
  searchEnabled: boolean;
  title: string;
  lede: string;
  /** The page's own address values, kept when the window changes. */
  query?: Record<string, string>;
  switches?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page-column flex min-w-0 flex-col gap-5 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-col gap-3">
        <Link
          href={reportsHref(window)}
          className="inline-flex items-center gap-1 self-start rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft aria-hidden className="size-4" />
          Reports
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="text-xl leading-7 font-semibold">{title}</h1>
          <p className="max-w-prose text-sm text-muted-foreground">{lede}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <WindowToggle current={window} basePath={`/reports/${id}`} searchEnabled={searchEnabled} query={query} />
          {switches}
        </div>
      </div>
      {children}
    </div>
  );
}

/** A white box with a level-2 heading, for one part of a report page. */
export function DetailBox({ heading, live, className, children }: { heading?: string; live?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 well p-4 ${className ?? ""}`}>
      {heading ? (
        <h2 aria-live={live ? "polite" : undefined} className="text-sm font-semibold text-foreground">
          {heading}
        </h2>
      ) : null}
      {children}
    </section>
  );
}
