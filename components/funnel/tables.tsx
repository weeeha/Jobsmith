"use client";

import type { ReactNode } from "react";

import { BarList, type BarRow } from "@/components/funnel/bar-list";
import { ChartWithTable } from "@/components/funnel/chart-with-table";
import { SectionHeader } from "@/components/super-ai/section-header";
import { TableView } from "@/components/super-ai/table-view";
import type { ColumnDef, ViewItem } from "@/components/super-ai/data-views-shared";
import type { CloseRow } from "@/lib/funnel/closes";
import type { CompanyRow } from "@/lib/funnel/companies";
import { conversionText } from "@/lib/funnel/format";
import type { ReachRow } from "@/lib/funnel/reach";
import type { StageDaysRow } from "@/lib/funnel/durations";
import type { ResponseSummary } from "@/lib/funnel/response";
import type { RateRow } from "@/lib/funnel/splits";
import { PHONE_WEEKS, type WeeklyBars } from "@/lib/funnel/weekly";
import { daysText } from "@/lib/funnel/median";

/** A titled block of the page. The header is a level-2 heading for assistive tech. */
export function FunnelSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <SectionHeader role="heading" aria-level={2} title={title} />
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      {children}
    </section>
  );
}

type Row<T> = T & ViewItem;

/** A table on a desktop and two-line rows on a phone, so nothing scrolls sideways. */
function DataTable<T extends ViewItem>({
  columns,
  items,
  phoneRow,
}: {
  columns: ColumnDef<T>[];
  items: T[];
  phoneRow: (item: T) => ReactNode;
}) {
  return (
    <>
      <div className="hidden md:block">
        <TableView items={items} columns={columns} />
      </div>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border md:hidden">
        {items.map((item) => (
          <li key={item.id} className="min-w-0 break-words px-3 py-2 text-sm">
            {phoneRow(item)}
          </li>
        ))}
      </ul>
    </>
  );
}

function TwoLine({ title, detail }: { title: ReactNode; detail: ReactNode }) {
  return (
    <>
      <span className="block font-medium text-foreground">{title}</span>
      <span className="block text-xs text-muted-foreground">{detail}</span>
    </>
  );
}

const RIGHT = "right" as const;

export function ReachSection({ rows }: { rows: ReachRow[] }) {
  const items: Row<ReachRow>[] = rows.map((r) => ({ ...r, id: r.kind }));
  const bars: BarRow[] = rows.map((r) => ({
    key: r.kind,
    label: r.label,
    value: String(r.reached),
    share: r.share,
    note: r.conversion ? conversionText(r.conversion) : undefined,
  }));
  const columns: ColumnDef<Row<ReachRow>>[] = [
    { id: "stage", header: "Stage", cell: (r) => r.label },
    { id: "reached", header: "Reached", align: RIGHT, cell: (r) => r.reached },
    { id: "conversion", header: "From the stage before", align: RIGHT, cell: (r) => (r.conversion ? conversionText(r.conversion) : "None") },
  ];
  return (
    <FunnelSection title="How far jobs got">
      <ChartWithTable title="How far jobs got" columns={columns} rows={items}>
        <BarList rows={bars} />
      </ChartWithTable>
    </FunnelSection>
  );
}

function stageDaysDetail(r: StageDaysRow): string {
  const counted = `${r.count} ${r.count === 1 ? "job" : "jobs"}`;
  return r.stillHere > 0 ? `${counted}, ${r.stillHere} still here` : counted;
}

export function StageDaysSection({ rows }: { rows: StageDaysRow[] }) {
  const items: Row<StageDaysRow>[] = rows.map((r) => ({ ...r, id: r.kind }));
  const biggest = Math.max(0, ...rows.map((r) => r.median ?? 0));
  const bars: BarRow[] = rows.map((r) => ({
    key: r.kind,
    label: r.label,
    value: r.text,
    share: r.median === null || biggest === 0 ? 0 : Math.round((r.median / biggest) * 100),
    note: stageDaysDetail(r),
  }));
  const columns: ColumnDef<Row<StageDaysRow>>[] = [
    { id: "stage", header: "Stage", cell: (r) => r.label },
    { id: "median", header: "Median", align: RIGHT, cell: (r) => r.text },
    { id: "count", header: "Jobs counted", align: RIGHT, cell: (r) => r.count },
    { id: "here", header: "Still here", align: RIGHT, cell: (r) => (r.stillHere > 0 ? `${r.stillHere} still here` : "None") },
  ];
  return (
    <FunnelSection title="Median days in each stage">
      <ChartWithTable title="Median days in each stage" columns={columns} rows={items}>
        <BarList rows={bars} />
      </ChartWithTable>
    </FunnelSection>
  );
}

export function WeeklySection({ weekly }: { weekly: WeeklyBars }) {
  const title = weekly.unit === "week" ? "Applications per week" : "Applications per month";
  const items = weekly.bars.map((b) => ({ ...b, id: b.key }));
  const bars: BarRow[] = weekly.bars.map((b) => ({ key: b.key, label: b.label, value: String(b.count), share: b.share }));
  const columns: ColumnDef<(typeof items)[number]>[] = [
    { id: "label", header: weekly.unit === "week" ? "Week of" : "Month", cell: (b) => b.label },
    { id: "count", header: "Applications", align: RIGHT, cell: (b) => b.count },
  ];
  return (
    <FunnelSection title={title} note={weekly.bars.length > PHONE_WEEKS ? `On a phone the last ${PHONE_WEEKS} are shown.` : undefined}>
      {weekly.bars.length === 0 ? (
        <p className="text-sm text-muted-foreground">No applications in this window.</p>
      ) : (
        <ChartWithTable title={title} columns={columns} rows={items}>
          <BarList rows={bars} phoneLimit={PHONE_WEEKS} />
        </ChartWithTable>
      )}
    </FunnelSection>
  );
}

function rateShare(r: RateRow): number {
  return r.rate.den === 0 ? 0 : Math.round((r.rate.num / r.rate.den) * 100);
}

export function ResponseSummaryLine({ response }: { response: ResponseSummary }) {
  return (
    <p className="text-sm text-muted-foreground">
      {`Responded ${response.responded}, no response ${response.noResponse}, still waiting ${response.waiting}. `}
      {response.medianDays === null
        ? `Days to first response: ${response.medianText}.`
        : `Median ${daysText(response.medianDays)} to the first response, over ${response.medianCount} jobs.`}
    </p>
  );
}

export function ResponseBySourceSection({ rows, response }: { rows: RateRow[]; response: ResponseSummary }) {
  const items: Row<RateRow>[] = rows.map((r) => ({ ...r, id: r.key }));
  const bars: BarRow[] = rows.map((r) => ({
    key: r.key,
    label: r.label,
    value: conversionText(r.rate),
    share: rateShare(r),
    note: `${r.applied} applied`,
  }));
  const columns: ColumnDef<Row<RateRow>>[] = [
    { id: "source", header: "Source", cell: (r) => r.label },
    { id: "applied", header: "Applied", align: RIGHT, cell: (r) => r.applied },
    { id: "rate", header: "Responded", align: RIGHT, cell: (r) => conversionText(r.rate) },
  ];
  return (
    <FunnelSection title="Response rate by source">
      <ResponseSummaryLine response={response} />
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No applied jobs in this window.</p>
      ) : (
        <ChartWithTable title="Response rate by source" columns={columns} rows={items}>
          <BarList rows={bars} />
        </ChartWithTable>
      )}
    </FunnelSection>
  );
}

export function ResponseByCvTable({ rows }: { rows: RateRow[] }) {
  const items: Row<RateRow>[] = rows.map((r) => ({ ...r, id: r.key }));
  const columns: ColumnDef<Row<RateRow>>[] = [
    { id: "cv", header: "CV", cell: (r) => r.label },
    { id: "applied", header: "Applied", align: RIGHT, cell: (r) => r.applied },
    { id: "rate", header: "Responded", align: RIGHT, cell: (r) => conversionText(r.rate) },
  ];
  return (
    <FunnelSection title="Response by CV">
      <DataTable
        columns={columns}
        items={items}
        phoneRow={(r) => <TwoLine title={r.label} detail={`${r.applied} applied, responded ${conversionText(r.rate)}`} />}
      />
    </FunnelSection>
  );
}

export function ClosesTable({ rows }: { rows: CloseRow[] }) {
  const items: Row<CloseRow>[] = rows.map((r) => ({ ...r, id: r.kind }));
  const columns: ColumnDef<Row<CloseRow>>[] = [
    { id: "stage", header: "Where it closed", cell: (r) => r.label },
    { id: "total", header: "Jobs", align: RIGHT, cell: (r) => r.total },
    {
      id: "reasons",
      header: "Reasons",
      cell: (r) =>
        Object.entries(r.reasons)
          .map(([reason, n]) => `${n} ${reason}`)
          .join(", "),
    },
  ];
  return (
    <FunnelSection title="Where jobs closed">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs closed in this window.</p>
      ) : (
        <DataTable columns={columns} items={items} phoneRow={(r) => r.line} />
      )}
    </FunnelSection>
  );
}

export function CompaniesTable({ rows }: { rows: CompanyRow[] }) {
  const items: Row<CompanyRow>[] = rows.map((r) => ({ ...r, id: r.companyId }));
  const columns: ColumnDef<Row<CompanyRow>>[] = [
    { id: "name", header: "Company", cell: (r) => r.name },
    { id: "jobs", header: "Jobs", align: RIGHT, cell: (r) => r.jobs },
    { id: "furthest", header: "Furthest", cell: (r) => r.furthestLabel },
    { id: "days", header: "Days active", align: RIGHT, cell: (r) => r.daysActive },
  ];
  return (
    <FunnelSection title="By company">
      <DataTable
        columns={columns}
        items={items}
        phoneRow={(r) => (
          <TwoLine
            title={r.name}
            detail={`${r.jobs} ${r.jobs === 1 ? "job" : "jobs"}, furthest ${r.furthestLabel}, ${daysText(r.daysActive)} active`}
          />
        )}
      />
    </FunnelSection>
  );
}
