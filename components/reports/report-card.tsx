import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Card } from "@/components/ui/card";
import type { Finding } from "@/lib/reports/findings";
import { cn } from "@/lib/utils";

// Twelve columns: one wide card beside a narrow one, then three in a row, then one across.
const SPAN_CLASS = {
  wide: "col-span-12 lg:col-span-8",
  third: "col-span-12 md:col-span-6 lg:col-span-4",
  full: "col-span-12",
} as const;

/**
 * One report on the dashboard. The title is the link and it stretches over the
 * whole card, so the card is one click target while its numbers stay plain
 * text for a screen reader. The card's reading comes first: a figure and the
 * words that say what it counts.
 */
export function ReportCard({
  href,
  title,
  finding,
  span,
  foot,
  children,
}: {
  href: string;
  title: string;
  finding: Finding;
  span: keyof typeof SPAN_CLASS;
  foot?: string;
  children?: ReactNode;
}) {
  return (
    <Card
      role="article"
      aria-label={title}
      data-slot="report-card"
      className={cn(
        "relative gap-3 px-4 pt-4 pb-5 transition duration-base ease-standard hover:shadow-lift-hover dark:hover:bg-surface-secondary",
        SPAN_CLASS[span],
      )}
    >
      <header className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 text-sm font-semibold text-foreground">
          <Link href={href} className="outline-none after:absolute after:inset-0">
            {title}
          </Link>
        </h2>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </header>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-semibold tabular-nums text-foreground">{finding.figure}</span>
        <span className="text-xs text-muted-foreground">{finding.text}</span>
      </p>
      {children}
      {foot ? <p className="mt-auto text-xs text-muted-foreground">{foot}</p> : null}
    </Card>
  );
}
