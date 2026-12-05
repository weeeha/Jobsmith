"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/super-ai/empty-state";
import { LocalTime } from "@/components/local-time";
import { CompanyLink } from "@/components/companies/company-link";
import { CompanyLogo } from "@/components/companies/company-logo";
import { ROW_CLASS } from "@/components/card-actions";
import { ClickableRow } from "@/components/clickable-row";
import { ActiveRowActions, ClosedRowActions } from "@/components/jobs/table-row-actions";
import { BAND_TONE, ToneChip } from "@/components/fit/fit-chips";
import { FIT_BAND_WORDS } from "@/lib/fit/bands";
import { boardFailedChip, FIT_MESSAGES } from "@/lib/fit/messages";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import {
  ACTIVE_COLUMNS,
  CLOSED_COLUMNS,
  DEFAULT_ACTIVE_SORT,
  DEFAULT_CLOSED_SORT,
  countLine,
  daysText,
  nextSort,
  sortRows,
  type ActiveRow,
  type ClosedRow,
  type Column,
  type Sort,
} from "@/lib/jobs/table";
import type { StageVocabulary } from "@/lib/packs/vocabulary";
import { cn } from "@/lib/utils";

// One white box on a soft shadow (dark: the raised surface), the header a
// white row over a hairline (design decision 1: no grey well). On a narrow
// screen the box scrolls sideways inside itself and the Role column stays
// pinned, so every row keeps its name in view while the rest slides under it.
// unslop-waive LAY-12 · render tier at 375 flags only cells past the box's own scroll edge, the page itself has 0px overflow · the Table's phone strategy is sideways scroll inside this box with Role pinned
const BOX = "overflow-x-auto rounded-well bg-card shadow-lift dark:shadow-none";
const CELL = "px-3 py-2.5 align-top";
const STICKY = "sticky left-0 z-10 bg-card max-lg:border-r max-lg:border-border";
// A body row opens its job from a click anywhere on it (design rule: every
// row is one click target), so it shows a hand and a hover fill; the pinned
// Role cell paints its own background, so it takes the fill too.
const ROW = cn(ROW_CLASS, "cursor-pointer border-b border-border transition-colors duration-fast ease-standard last:border-b-0 hover:bg-surface-hover");
const STICKY_ROW = "transition-colors duration-fast ease-standard group-hover/card:bg-surface-hover";
const PLAIN_LINK = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const MUTED = "text-muted-foreground";

function SortableHead<R, K extends string>({
  columns,
  sort,
  onSort,
}: {
  columns: readonly Column<R, K>[];
  sort: Sort<K>;
  onSort: (key: K) => void;
}) {
  return (
    <thead>
      <tr className="border-b border-border">
        {columns.map((column, index) => {
          const sorted = column.key === sort.key;
          return (
            <th
              key={column.key}
              scope="col"
              aria-sort={sorted ? sort.dir : "none"}
              className={cn("p-0 text-left text-xs font-medium text-muted-foreground", index === 0 && STICKY)}
            >
              <button
                type="button"
                onClick={() => onSort(column.key)}
                className="flex h-9 w-full items-center gap-1 rounded-sm px-3 text-left whitespace-nowrap outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                {column.label}
                {/* The arrow's space is kept on every column, so sorting never
                    widens a header and moves the row under the pointer. */}
                <span aria-hidden="true" className={cn("size-3.5 text-foreground", !sorted && "invisible")}>
                  {sorted && sort.dir === "descending" ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />}
                </span>
              </button>
            </th>
          );
        })}
        {/* The actions column: last, unlabelled on screen, and as wide as
            its row actions whether they show or not (design rule 10). */}
        <th scope="col" className="w-px p-0">
          <span className="sr-only">Actions</span>
        </th>
      </tr>
    </thead>
  );
}

function RoleCell({ slug, role, company }: { slug: string; role: string; company: string }) {
  return (
    <th scope="row" className={cn(CELL, STICKY, STICKY_ROW, "max-w-48 text-left font-medium md:max-w-64")}>
      {/* At least 24px tall, so a one-line role is still a fair tap target. */}
      <Link href={`/jobs/${slug}`} aria-label={`${role} at ${company}`} className={cn(PLAIN_LINK, "inline-flex min-h-6 items-center")}>
        {role}
      </Link>
    </th>
  );
}

function CompanyCell({ companyId, company, logoUrl }: { companyId: string; company: string; logoUrl: string | null }) {
  return (
    <td className={CELL}>
      <span className="flex items-center gap-2 whitespace-nowrap">
        <CompanyLogo name={company} src={logoUrl} size="xs" />
        <CompanyLink companyId={companyId} name={company} className="inline-flex min-h-6 items-center" />
      </span>
    </td>
  );
}

function FitCell({ fit }: { fit: ActiveRow["fit"] }) {
  return (
    <td className={CELL}>
      <span className="flex flex-wrap gap-1">
        {fit?.scoring ? (
          <ToneChip tone="outline">{FIT_MESSAGES.boardScoring}</ToneChip>
        ) : fit && fit.score !== null && fit.band !== null ? (
          <ToneChip tone={BAND_TONE[fit.band]} data-band={fit.band}>
            {fit.score} {FIT_BAND_WORDS[fit.band]}
          </ToneChip>
        ) : (
          <ToneChip tone="outline">Not scored</ToneChip>
        )}
        {fit && fit.failed.length > 0 ? <ToneChip tone="action">{boardFailedChip(fit.failed)}</ToneChip> : null}
      </span>
    </td>
  );
}

function useSort<K extends string>(initial: Sort<K>) {
  const [sort, setSort] = React.useState(initial);
  return [sort, (key: K) => setSort((current) => nextSort(current, key))] as const;
}

export function ActiveJobsTable({ rows, vocabulary }: { rows: ActiveRow[]; vocabulary: StageVocabulary }) {
  const [sort, onSort] = useSort(DEFAULT_ACTIVE_SORT);
  const sorted = React.useMemo(() => sortRows(rows, ACTIVE_COLUMNS, sort), [rows, sort]);
  const label = ACTIVE_COLUMNS.find((c) => c.key === sort.key)!.label;

  if (rows.length === 0) return <EmptyState title="No active jobs." description="Jobs you add show up here, one row each." />;

  return (
    <div>
      <div className={BOX}>
        <table className="w-full min-w-5xl border-collapse text-sm">
          <caption className="sr-only">Active jobs, sorted by {label.toLowerCase()}, {sort.dir}</caption>
          <SortableHead columns={ACTIVE_COLUMNS} sort={sort} onSort={onSort} />
          <tbody>
            {sorted.map((row) => (
              <ClickableRow key={row.id} href={`/jobs/${row.slug}`} className={ROW}>
                <RoleCell slug={row.slug} role={row.role} company={row.company} />
                <CompanyCell companyId={row.companyId} company={row.company} logoUrl={row.logoUrl} />
                <td className={CELL}>
                  <Badge variant="secondary">{row.stageLabel}</Badge>
                </td>
                <FitCell fit={row.fit} />
                <td className={cn(CELL, "whitespace-nowrap tabular-nums")}>{daysText(row.daysInStage)}</td>
                <td className={cn(CELL, "max-w-64")}>
                  {row.nextAction ? (
                    <>
                      <span className="block truncate" title={row.nextAction}>
                        {row.nextAction}
                      </span>
                      {row.nextActionAt ? (
                        <span className={cn("block text-xs", MUTED)}>
                          <LocalTime value={row.nextActionAt} mode="day" />
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className={MUTED}>None set</span>
                  )}
                </td>
                <td className={cn(CELL, MUTED)}>{row.location ?? "Not listed"}</td>
                <td className={cn(CELL, MUTED, "whitespace-nowrap tabular-nums")}>{row.pay ?? "Not listed"}</td>
                <ActiveRowActions row={row} vocabulary={vocabulary} />
              </ClickableRow>
            ))}
          </tbody>
        </table>
      </div>
      <p className={cn("mt-2 text-xs", MUTED)}>{countLine(rows.length, "active", label)}</p>
    </div>
  );
}

export function ClosedJobsTable({ rows }: { rows: ClosedRow[] }) {
  const [sort, onSort] = useSort(DEFAULT_CLOSED_SORT);
  const sorted = React.useMemo(() => sortRows(rows, CLOSED_COLUMNS, sort), [rows, sort]);
  const label = CLOSED_COLUMNS.find((c) => c.key === sort.key)!.label;

  if (rows.length === 0) return <EmptyState title="No closed jobs." />;

  return (
    <div>
      <div className={BOX}>
        <table className="w-full min-w-3xl border-collapse text-sm">
          <caption className="sr-only">Closed jobs, sorted by {label.toLowerCase()}, {sort.dir}</caption>
          <SortableHead columns={CLOSED_COLUMNS} sort={sort} onSort={onSort} />
          <tbody>
            {sorted.map((row) => (
              <ClickableRow key={row.id} href={`/jobs/${row.slug}`} className={ROW}>
                <RoleCell slug={row.slug} role={row.role} company={row.company} />
                <CompanyCell companyId={row.companyId} company={row.company} logoUrl={row.logoUrl} />
                <td className={cn(CELL, MUTED)}>{row.closedStage ?? "Not recorded"}</td>
                <td className={CELL}>{CLOSED_REASON_LABELS[row.reason]}</td>
                <td className={cn(CELL, MUTED, "whitespace-nowrap")}>
                  <LocalTime value={row.closedAt} mode="date" />
                </td>
                <ClosedRowActions row={row} />
              </ClickableRow>
            ))}
          </tbody>
        </table>
      </div>
      <p className={cn("mt-2 text-xs", MUTED)}>{countLine(rows.length, "closed", label)}</p>
    </div>
  );
}
