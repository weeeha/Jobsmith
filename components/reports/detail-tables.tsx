import Link from "next/link";

import type { PickRow } from "@/components/reports/pick-bars";
import { ReportTable } from "@/components/reports/report-table";

const LINK_CLASS =
  "rounded-sm text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:font-semibold";

/** The stage picker as a table: the same rows, the stage name still the link that picks it. */
export function PickTable({ label, rows, current, headers }: { label: string; rows: PickRow[]; current: string; headers: [string, string, string] }) {
  return (
    <ReportTable
      label={label}
      columns={[
        { id: "label", header: headers[0] },
        { id: "value", header: headers[1], align: "right" },
        { id: "note", header: headers[2], align: "right" },
      ]}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          <Link key="link" href={row.href} scroll={false} aria-current={row.key === current ? "true" : undefined} className={LINK_CLASS}>
            {row.label}
          </Link>,
          row.value,
          row.note ?? "None",
        ],
      }))}
    />
  );
}

export type CompanyLine = {
  id: string;
  name: string;
  href: string;
  jobs: number;
  furthestLabel: string;
  daysActive: number;
  /** The day of the latest activity, already formatted. */
  lastActive: string;
};

/** Companies as a table on a desktop and two-line rows on a phone. Each name opens the company's profile. */
export function CompanyTable({ rows }: { rows: CompanyLine[] }) {
  return (
    <>
      <div className="max-md:hidden">
        <ReportTable
          label="Companies"
          columns={[
            { id: "name", header: "Company" },
            { id: "jobs", header: "Jobs", align: "right" },
            { id: "furthest", header: "Furthest stage" },
            { id: "days", header: "Days active", align: "right" },
            { id: "last", header: "Last activity", align: "right" },
          ]}
          rows={rows.map((row) => ({
            key: row.id,
            cells: [
              <Link key="link" href={row.href} className={LINK_CLASS}>
                {row.name}
              </Link>,
              row.jobs,
              row.furthestLabel,
              row.daysActive,
              row.lastActive,
            ],
          }))}
        />
      </div>
      <ul className="flex flex-col divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex min-w-0 flex-col py-2 text-sm first:pt-0 last:pb-0">
            <Link href={row.href} className={`${LINK_CLASS} break-words`}>
              {row.name}
            </Link>
            <span className="text-xs text-muted-foreground">
              {`${row.jobs} ${row.jobs === 1 ? "job" : "jobs"}, furthest ${row.furthestLabel}, last activity ${row.lastActive}`}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
