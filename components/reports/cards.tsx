import type { CSSProperties } from "react";

import { BarList, type BarRow } from "@/components/funnel/bar-list";
import { ColumnChart, CountRows, SplitBar } from "@/components/reports/charts";
import { ReportCard } from "@/components/reports/report-card";
import { daysText } from "@/lib/funnel/median";
import { weakestStep } from "@/lib/funnel/reach";
import type { FunnelReport } from "@/lib/funnel/report";
import type { Bar } from "@/lib/funnel/weekly";
import {
  addedFinding, closeLines, companiesFinding, goalFoot, outcomesFinding, responseFinding, stagesFinding, timeFinding, topCompanies,
} from "@/lib/reports/findings";
import { REPORT_TITLES, reportHref } from "@/lib/reports/ids";

const CARD_COMPANIES = 4;
const CARD_CLOSE_LINES = 4;

/** The six cards. `recent` holds the last weeks of applications, oldest first, ending this week. */
export function ReportCards({ report, recent, weeklyGoal = null }: { report: FunnelReport; recent: Bar[]; weeklyGoal?: number | null }) {
  const window = report.window;

  const weakest = weakestStep(report.reached)?.row.kind;
  const reachBars: BarRow[] = report.reached.map((row) => {
    const c = row.conversion;
    // The share that moved on from the stage above. A percentage only once enough jobs entered the step; the count always.
    const trail =
      c && c.den > 0
        ? { figure: c.label.endsWith("%") ? c.label : undefined, text: `${c.num} of ${c.den}`, marked: row.kind === weakest ? "the weakest step" : undefined }
        : undefined;
    return { key: row.kind, label: row.label, value: String(row.reached), share: row.share, trail };
  });

  const timed = report.stageDays.filter((row) => row.median !== null);
  const untimed = report.stageDays.length - timed.length;
  const slowest = Math.max(0, ...timed.map((row) => row.median ?? 0));
  const timeBars: BarRow[] = timed.map((row) => ({
    key: row.kind,
    label: row.label,
    value: row.text,
    share: slowest === 0 ? 0 : Math.round(((row.median ?? 0) / slowest) * 100),
    note: `${row.count} ${row.count === 1 ? "job" : "jobs"}`,
  }));

  const closed = report.closes.reduce((sum, row) => sum + row.total, 0);
  const open = report.tiles.jobs - closed;
  const lines = closeLines(report.closes);

  const companies = topCompanies(report.companies, CARD_COMPANIES);
  const longest = Math.max(0, ...companies.map((row) => row.daysActive));

  const { response } = report;

  return (
    <div data-slot="report-cards" className="grid grid-cols-12 gap-3">
      <ReportCard href={reportHref("stages", window)} title={REPORT_TITLES.stages} finding={stagesFinding(report)} span="wide">
        <BarList rows={reachBars} headers={["Stage", "Jobs that got here", "Moved on"]} />
      </ReportCard>

      <ReportCard href={reportHref("added", window)} title={REPORT_TITLES.added} finding={addedFinding(recent, weeklyGoal)} span="third" foot={goalFoot(recent, weeklyGoal)}>
        <ColumnChart bars={recent} goal={weeklyGoal} label={`Applications per week, ${recent[0]?.label ?? ""} to ${recent[recent.length - 1]?.label ?? ""}`} />
      </ReportCard>

      <ReportCard
        href={reportHref("response", window)}
        title={REPORT_TITLES.response}
        finding={responseFinding(report)}
        span="third"
        foot={response.medianDays === null ? "Too few replies to tell how long one takes" : `Median ${daysText(response.medianDays)} to the first reply`}
      >
        <SplitBar
          parts={[
            { key: "replied", label: "Replied", count: response.responded, tone: "strong" },
            { key: "none", label: "No reply", count: response.noResponse, tone: "quiet" },
            { key: "waiting", label: "Still waiting", count: response.waiting, tone: "open" },
          ]}
        />
      </ReportCard>

      <ReportCard
        href={reportHref("time", window)}
        title={REPORT_TITLES.time}
        finding={timeFinding(report)}
        span="third"
        foot={untimed === 0 ? undefined : `${untimed} ${untimed === 1 ? "stage has" : "stages have"} too few jobs to tell`}
      >
        {timeBars.length > 0 ? <BarList rows={timeBars} /> : null}
      </ReportCard>

      <ReportCard
        href={reportHref("outcomes", window)}
        title={REPORT_TITLES.outcomes}
        finding={outcomesFinding(report)}
        span="third"
        foot={`${open} ${open === 1 ? "job is" : "jobs are"} still open`}
      >
        {lines.length > 0 ? <CountRows rows={lines.slice(0, CARD_CLOSE_LINES)} /> : null}
      </ReportCard>

      <ReportCard href={reportHref("companies", window)} title={REPORT_TITLES.companies} finding={companiesFinding(report)} span="full">
        {companies.length > 0 ? (
          <table className="w-full table-fixed text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pb-1.5 pe-3 font-medium md:w-1/4">Company</th>
                <th scope="col" className="w-16 pb-1.5 pe-6 text-right font-medium max-md:hidden">Jobs</th>
                <th scope="col" className="pb-1.5 pe-3 font-medium max-md:hidden">Furthest</th>
                <td className="w-1/3 pb-1.5 max-md:hidden" />
                <th scope="col" className="w-24 pb-1.5 text-right font-medium">Days active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border border-t border-border">
              {companies.map((row) => (
                <tr key={row.companyId}>
                  <th scope="row" className="py-1.5 pe-3 font-normal break-words text-foreground">
                    {row.name}
                    {/* On a phone the stage sits under the name, so neither is cut short. */}
                    <span className="block text-xs text-muted-foreground md:hidden">{`Furthest: ${row.furthestLabel}`}</span>
                  </th>
                  <td className="py-1.5 pe-6 text-right tabular-nums max-md:hidden">{row.jobs}</td>
                  <td className="py-1.5 pe-3 break-words max-md:hidden">{row.furthestLabel}</td>
                  <td aria-hidden className="py-1.5 pe-3 max-md:hidden">
                    <span className="flex h-2 rounded-sm bg-chart-grid">
                      <span
                        className="h-full w-[var(--share)] rounded-sm bg-chart-1"
                        style={{ "--share": `${longest === 0 ? 0 : Math.round((row.daysActive / longest) * 100)}%` } as CSSProperties}
                      />
                    </span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{row.daysActive}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </ReportCard>
    </div>
  );
}
