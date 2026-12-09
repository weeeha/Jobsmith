import { BarList } from "@/components/funnel/bar-list";
import { WeeklyGoal, type WeeklyGoalAction } from "@/components/funnel/weekly-goal";
import { SplitBar, TONE_CLASS, type Tone } from "@/components/reports/charts";
import { CompanyTable, PickTable, type CompanyLine } from "@/components/reports/detail-tables";
import { DetailBox, DetailShell } from "@/components/reports/detail-shell";
import { JobList } from "@/components/reports/job-list";
import { LinkSwitch } from "@/components/reports/link-switch";
import { PickBars, type PickRow } from "@/components/reports/pick-bars";
import { ReportTable } from "@/components/reports/report-table";
import { EmptyState } from "@/components/super-ai/empty-state";
import type { ReportJobRow } from "@/lib/db/scoped";
import { conversionText, formatIsoDate } from "@/lib/funnel/format";
import type { FunnelFacts } from "@/lib/funnel/load";
import type { Conversion } from "@/lib/funnel/types";
import { daysText } from "@/lib/funnel/median";
import { REACH_KINDS, REACH_LABELS, SOURCE_LABELS } from "@/lib/funnel/reach";
import { NO_RESPONSE_DAYS } from "@/lib/funnel/response";
import { appliedInWeek, weeklyBars } from "@/lib/funnel/weekly";
import { STAGE_KIND_LIST, type StageKind } from "@/lib/pipeline/kinds";
import { CLOSED_REASONS } from "@/lib/pipeline/values";
import { REPORT_TITLES, type ReportId, reportHref } from "@/lib/reports/ids";
import { closedAtLabel, closedFacts, jobLines, lastActivity, reachedAtLeast, slowestInStage } from "@/lib/reports/jobs";
import { pickParam } from "@/lib/reports/params";
import { cn } from "@/lib/utils";

export type DetailProps = {
  data: FunnelFacts;
  titles: ReportJobRow[];
  params: Record<string, string | string[] | undefined>;
  /** Saves the weekly goal; the weekly report offers the control when the page passes it. */
  goalAction?: WeeklyGoalAction;
};

const VIEWS = ["chart", "table"] as const;
const SPLITS = ["none", "source"] as const;
// One fill per source, in the order the sources are listed.
const SOURCE_TONES: Tone[] = ["strong", "quiet", "open", "second"];
const APPLIED_RANK = REACH_KINDS.indexOf("applied");
const SCREEN_RANK = REACH_KINDS.indexOf("recruiter_screen");
const SLOWEST_SHOWN = 10;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The address values that differ from a page's defaults, so a default never clutters a link. */
function nonDefault(values: Record<string, string>, defaults: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => defaults[key] !== value));
}

function Empty() {
  return (
    <EmptyState size="page" title="No jobs in this window yet." description="Jobs you add show up here once they start inside the window." />
  );
}

function viewSwitch(id: ReportId, data: FunnelFacts, view: string, rest: Record<string, string>) {
  return (
    <LinkSwitch
      label="Show as"
      current={view}
      options={[
        { value: "chart", label: "Chart", href: reportHref(id, data.report.window, rest) },
        { value: "table", label: "Table", href: reportHref(id, data.report.window, { ...rest, view: "table" }) },
      ]}
    />
  );
}

export function StagesDetail({ data, titles, params }: DetailProps) {
  const { report, facts } = data;
  const stage = pickParam(params.stage, REACH_KINDS, "applied");
  const view = pickParam(params.view, VIEWS, "chart");
  const split = pickParam(params.split, SPLITS, "none");
  const defaults = { stage: "applied", view: "chart", split: "none" };
  const keep = nonDefault({ stage, view, split }, defaults);
  const sources = split === "source" ? report.reachedBySource : [];
  const rows: PickRow[] = report.reached.map((row, index) => ({
    key: row.kind,
    label: row.label,
    // Read against the stage above it: "8 of 11 from Applied". No ratio under a stage nobody reached.
    note: row.conversion && row.conversion.den > 0 ? `${row.conversion.num} of ${row.conversion.den} from ${report.reached[index - 1].label}` : undefined,
    value: String(row.reached),
    share: row.share,
    href: reportHref("stages", report.window, nonDefault({ stage: row.kind, view, split }, defaults)),
    parts: split === "source" ? sources.map((source, at) => ({ key: source.key, count: source.reached[index], tone: SOURCE_TONES[at] })) : undefined,
  }));
  const reached = reachedAtLeast(facts, REACH_KINDS.indexOf(stage));
  const sourceNotes = split === "source" ? new Map(reached.map((f) => [f.job.id, SOURCE_LABELS[f.job.source]])) : undefined;
  const label = REACH_LABELS[stage];
  return (
    <DetailShell
      id="stages"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={REPORT_TITLES.stages}
      lede="Each bar counts the jobs that reached that stage, whether or not they moved on. Pick a stage to see the jobs behind its number."
      query={keep}
      switches={
        report.tiles.jobs === 0 ? undefined : (
          <div className="flex flex-wrap items-center gap-2">
            <LinkSwitch
              label="Split by"
              current={split}
              options={[
                { value: "none", label: "No split", href: reportHref("stages", report.window, nonDefault({ stage, view }, defaults)) },
                { value: "source", label: "By source", href: reportHref("stages", report.window, nonDefault({ stage, view, split: "source" }, defaults)) },
              ]}
            />
            {viewSwitch("stages", data, view, nonDefault({ stage, split }, defaults))}
          </div>
        )
      }
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-12">
          <DetailBox heading="Jobs that reached each stage" className="lg:col-span-7">
            {view === "table" ? (
              <PickTable label="Jobs that reached each stage" rows={rows} current={stage} headers={["Stage", "Jobs", "From the stage before"]} />
            ) : (
              <PickBars label="Stages" rows={rows} current={stage} />
            )}
            {split === "source" ? (
              <ul data-slot="source-legend" aria-label="Sources" className="flex flex-col gap-1 border-t border-border pt-3 text-xs">
                {sources.map((source, at) => {
                  const applied = source.reached[APPLIED_RANK];
                  return (
                    <li key={source.key} className="flex items-center gap-2">
                      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-xs", TONE_CLASS[SOURCE_TONES[at]])} />
                      <span className="min-w-0 flex-1 text-foreground">{source.label}</span>
                      <span className="text-right tabular-nums text-muted-foreground">
                        {applied === 0
                          ? `${count(source.reached[0], "job", "jobs")}, none applied to yet`
                          : `${source.reached[SCREEN_RANK]} of ${applied} applied reached a recruiter screen`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </DetailBox>
          <DetailBox
            live
            heading={reached.length === 0 ? `No job has reached ${label} yet` : `${count(reached.length, "job", "jobs")} reached ${label}`}
            className="lg:col-span-5"
          >
            {reached.length === 0 ? null : <JobList lines={jobLines(reached, titles)} notes={sourceNotes} empty="These jobs are no longer in your list." />}
          </DetailBox>
        </div>
      )}
    </DetailShell>
  );
}

export function TimeDetail({ data, titles, params }: DetailProps) {
  const { report, facts, now } = data;
  const kinds = STAGE_KIND_LIST as readonly StageKind[];
  const stage = pickParam(params.stage, kinds, "applied");
  const view = pickParam(params.view, VIEWS, "chart");
  const keep = nonDefault({ stage, view }, { stage: "applied", view: "chart" });
  const slowest = Math.max(0, ...report.stageDays.map((row) => row.median ?? 0));
  const rows: PickRow[] = report.stageDays.map((row) => ({
    key: row.kind,
    label: row.label,
    note: row.stillHere > 0 ? `${count(row.count, "job", "jobs")}, ${row.stillHere} still here` : count(row.count, "job", "jobs"),
    value: row.text,
    share: row.median === null || slowest === 0 ? 0 : Math.round((row.median / slowest) * 100),
    href: reportHref("time", report.window, nonDefault({ stage: row.kind, view }, { stage: "applied", view: "chart" })),
  }));
  const waits = slowestInStage(facts, stage, now, SLOWEST_SHOWN);
  const notes = new Map(waits.map((wait) => [wait.fact.job.id, wait.stillHere ? `${daysText(wait.days)}, still here` : daysText(wait.days)]));
  const label = report.stageDays.find((row) => row.kind === stage)?.label ?? REACH_LABELS[stage];
  return (
    <DetailShell
      id="time"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={REPORT_TITLES.time}
      lede="The median number of days a job spent in each stage, over the jobs that have left it. Pick a stage to see the jobs that stayed longest."
      query={keep}
      switches={report.tiles.jobs === 0 ? undefined : viewSwitch("time", data, view, nonDefault({ stage }, { stage: "applied" }))}
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-12">
          <DetailBox heading="Median days in each stage" className="lg:col-span-7">
            {view === "table" ? (
              <PickTable label="Median days in each stage" rows={rows} current={stage} headers={["Stage", "Median", "Jobs counted"]} />
            ) : (
              <PickBars label="Stages" rows={rows} current={stage} />
            )}
          </DetailBox>
          <DetailBox live heading={waits.length === 0 ? `No job has been in ${label} yet` : `Longest in ${label}`} className="lg:col-span-5">
            {waits.length === 0 ? null : (
              <JobList lines={jobLines(waits.map((wait) => wait.fact), titles)} notes={notes} empty="These jobs are no longer in your list." />
            )}
          </DetailBox>
        </div>
      )}
    </DetailShell>
  );
}

export function AddedDetail({ data, titles, params, goalAction }: DetailProps) {
  const { report, facts, timeZone, weeklyGoal } = data;
  const by = pickParam(params.by, ["week", "month"] as const, report.weekly.unit);
  const view = pickParam(params.view, VIEWS, "chart");
  const weekly = weeklyBars(facts, timeZone, by);
  const total = weekly.bars.reduce((sum, bar) => sum + bar.count, 0);
  // By week, each bar picks its week and the jobs sent in it are listed; the latest week is picked to start.
  const lastWeek = by === "week" && weekly.bars.length > 0 ? weekly.bars[weekly.bars.length - 1].key : "";
  const week = by === "week" ? pickParam(params.week, weekly.bars.map((bar) => bar.key), lastWeek) : "";
  const defaults = { by: report.weekly.unit, view: "chart", week: lastWeek };
  const goalNote = (sent: number) => (weeklyGoal === null ? "No goal set" : sent >= weeklyGoal ? "Met the goal" : `${weeklyGoal - sent} short of the goal`);
  const weekRows: PickRow[] = weekly.bars.map((bar) => ({
    key: bar.key,
    label: bar.label,
    note: weeklyGoal === null ? undefined : goalNote(bar.count),
    value: String(bar.count),
    share: bar.share,
    href: reportHref("added", report.window, nonDefault({ by, view, week: bar.key }, defaults)),
  }));
  const picked = weekly.bars.find((bar) => bar.key === week);
  const sent = picked ? appliedInWeek(facts, timeZone, picked.key) : [];
  const heading = weekly.bars.length === 0 ? "No applications in this window" : `${count(total, "application", "applications")}, ${by} by ${by}${weekly.cropped ? `, last ${weekly.bars.length} ${by}s` : ""}`;
  const title = by === "month" ? "Applications per month" : REPORT_TITLES.added;
  return (
    <DetailShell
      id="added"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={title}
      lede={`Each bar counts the applications sent in that ${by}, by the day the job entered Applied. A ${by} with none stays in as an empty bar.${by === "week" ? " Pick a week to see the jobs sent in it." : ""}`}
      query={nonDefault({ by, view, week }, defaults)}
      switches={
        report.tiles.jobs === 0 ? undefined : (
          <div className="flex flex-wrap items-center gap-2">
            <LinkSwitch
              label="Group by"
              current={by}
              options={(["week", "month"] as const).map((unit) => ({
                value: unit,
                label: unit === "week" ? "By week" : "By month",
                href: reportHref("added", report.window, nonDefault({ by: unit, view }, { by: defaults.by, view: defaults.view })),
              }))}
            />
            {viewSwitch("added", data, view, nonDefault({ by, week }, defaults))}
            {by === "week" && goalAction ? <WeeklyGoal value={weeklyGoal} action={goalAction} /> : null}
          </div>
        )
      }
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        by === "week" && picked ? (
          <div className="grid items-start gap-3 lg:grid-cols-12">
            <DetailBox heading={heading} className="lg:col-span-7">
              {view === "table" ? (
                <PickTable label={title} rows={weekRows.map((row) => ({ ...row, note: goalNote(Number(row.value)) }))} current={week} headers={["Week of", "Applications", "Against the goal"]} />
              ) : (
                <PickBars label="Weeks" rows={weekRows} current={week} />
              )}
            </DetailBox>
            <DetailBox
              live
              heading={sent.length === 0 ? `No applications went out in the week of ${picked.label}` : `${count(sent.length, "application", "applications")} sent in the week of ${picked.label}`}
              className="lg:col-span-5"
            >
              {sent.length === 0 ? null : <JobList lines={jobLines(sent, titles)} empty="These jobs are no longer in your list." />}
            </DetailBox>
          </div>
        ) : (
        <DetailBox heading={heading}>
          {weekly.bars.length === 0 ? null : view === "table" ? (
            <ReportTable
              label={title}
              columns={[
                { id: "label", header: by === "week" ? "Week of" : "Month" },
                { id: "count", header: "Applications", align: "right" },
              ]}
              rows={weekly.bars.map((bar) => ({ key: bar.key, cells: [bar.label, bar.count] }))}
            />
          ) : (
            <BarList rows={weekly.bars.map((bar) => ({ key: bar.key, label: bar.label, value: String(bar.count), share: bar.share }))} />
          )}
        </DetailBox>
        )
      )}
    </DetailShell>
  );
}

/** Replies over the applications that have an answer either way; with none decided yet there is no ratio to show. */
const repliedText = (rate: Conversion) => (rate.den === 0 ? "Still waiting" : conversionText(rate));

const RATE_COLUMNS = [
  { id: "applied", header: "Applied", align: "right" as const },
  { id: "rate", header: "Replied", align: "right" as const },
];

export function ResponseDetail({ data }: DetailProps) {
  const { report } = data;
  const { response } = report;
  const sent = response.responded + response.noResponse + response.waiting;
  return (
    <DetailShell
      id="response"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={REPORT_TITLES.response}
      lede={`An application counts as replied once the job moves past Applied or closes with an answer. After ${NO_RESPONSE_DAYS} days without one it counts as no reply; until then it is still waiting.`}
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-12">
          <DetailBox heading={sent === 0 ? "No applications in this window" : `Replies to ${count(sent, "application", "applications")}`} className="lg:col-span-5">
            {sent === 0 ? null : (
              <>
                <SplitBar
                  parts={[
                    { key: "replied", label: "Replied", count: response.responded, tone: "strong" },
                    { key: "none", label: "No reply", count: response.noResponse, tone: "quiet" },
                    { key: "waiting", label: "Still waiting", count: response.waiting, tone: "open" },
                  ]}
                />
                <p className="text-xs text-muted-foreground">
                  {response.medianDays === null
                    ? "Too few replies to tell how long one takes."
                    : `Median ${daysText(response.medianDays)} to the first reply, over ${count(response.medianCount, "job", "jobs")}.`}
                </p>
              </>
            )}
          </DetailBox>
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            <DetailBox heading="By where the job came from">
              {report.responseBySource.length === 0 ? (
                <p className="text-sm text-muted-foreground">No applied jobs in this window.</p>
              ) : (
                <ReportTable
                  label="Replies by where the job came from"
                  columns={[{ id: "source", header: "Source" }, ...RATE_COLUMNS]}
                  rows={report.responseBySource.map((row) => ({ key: row.key, cells: [row.label, row.applied, repliedText(row.rate)] }))}
                />
              )}
            </DetailBox>
            <DetailBox heading="By CV">
              {report.responseByCv.length === 0 ? (
                <p className="text-sm text-muted-foreground">No applied jobs in this window.</p>
              ) : (
                <ReportTable
                  label="Replies by CV"
                  columns={[{ id: "cv", header: "CV" }, ...RATE_COLUMNS]}
                  rows={report.responseByCv.map((row) => ({ key: row.key, cells: [row.label, row.applied, repliedText(row.rate)] }))}
                />
              )}
            </DetailBox>
          </div>
        </div>
      )}
    </DetailShell>
  );
}

export function OutcomesDetail({ data, titles }: DetailProps) {
  const { report, facts } = data;
  const closed = closedFacts(facts);
  const notes = new Map(closed.map((fact) => [fact.job.id, `closed at ${closedAtLabel(fact)}`]));
  return (
    <DetailShell
      id="outcomes"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={REPORT_TITLES.outcomes}
      lede="Closed jobs by the stage they closed at and the reason. A job closed before it was applied to counts as dropped."
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-12">
          <DetailBox heading="By stage and reason" className="lg:col-span-7">
            {report.closes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No jobs closed in this window.</p>
            ) : (
              <ReportTable
                label="Closed jobs by stage and reason"
                columns={[
                  { id: "stage", header: "Where it closed" },
                  { id: "total", header: "Jobs", align: "right" },
                  { id: "reasons", header: "Reasons" },
                ]}
                rows={report.closes.map((row) => ({
                  key: row.kind,
                  cells: [
                    row.label,
                    row.total,
                    CLOSED_REASONS.filter((reason) => row.reasons[reason])
                      .map((reason) => `${row.reasons[reason]} ${reason}`)
                      .join(", "),
                  ],
                }))}
              />
            )}
          </DetailBox>
          <DetailBox heading={closed.length === 0 ? "No job has closed yet" : count(closed.length, "closed job", "closed jobs")} className="lg:col-span-5">
            {closed.length === 0 ? null : <JobList lines={jobLines(closed, titles)} notes={notes} empty="These jobs are no longer in your list." />}
          </DetailBox>
        </div>
      )}
    </DetailShell>
  );
}

const SORTS = ["jobs", "furthest", "recent"] as const;
const SORT_LABELS: Record<(typeof SORTS)[number], string> = { jobs: "Jobs", furthest: "Furthest stage", recent: "Last activity" };

/** The calendar day in the zone, as "28 Nov 2026". */
function localDay(at: Date, timeZone: string): string {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  return formatIsoDate(iso);
}

export function CompaniesDetail({ data, params }: DetailProps) {
  const { report, facts, lastEventAt, timeZone } = data;
  const sort = pickParam(params.sort, SORTS, "jobs");
  const last = lastActivity(facts, lastEventAt);
  const sorted = [...report.companies].sort((a, b) => {
    if (sort === "furthest") return REACH_KINDS.indexOf(b.furthest) - REACH_KINDS.indexOf(a.furthest) || a.name.localeCompare(b.name);
    if (sort === "recent") return (last.get(b.companyId)?.getTime() ?? 0) - (last.get(a.companyId)?.getTime() ?? 0) || a.name.localeCompare(b.name);
    return b.jobs - a.jobs || a.name.localeCompare(b.name);
  });
  const rows: CompanyLine[] = sorted.map((row) => {
    const at = last.get(row.companyId);
    return {
      id: row.companyId,
      name: row.name,
      href: `/companies?company=${row.companyId}`,
      jobs: row.jobs,
      furthestLabel: row.furthestLabel,
      daysActive: row.daysActive,
      lastActive: at ? localDay(at, timeZone) : "None",
    };
  });
  return (
    <DetailShell
      id="companies"
      window={report.window}
      searchEnabled={report.searchStartedOn !== null}
      title={REPORT_TITLES.companies}
      lede="One row per company with a job in this window. Days active run from the first job's start to today, or to the last close when every job there is closed."
      query={nonDefault({ sort }, { sort: "jobs" })}
      switches={
        report.tiles.jobs === 0 ? undefined : (
          <LinkSwitch
            label="Sort by"
            current={sort}
            options={SORTS.map((value) => ({
              value,
              label: SORT_LABELS[value],
              href: reportHref("companies", report.window, nonDefault({ sort: value }, { sort: "jobs" })),
            }))}
          />
        )
      }
    >
      {report.tiles.jobs === 0 ? (
        <Empty />
      ) : (
        <DetailBox heading={count(rows.length, "company", "companies")}>
          <CompanyTable rows={rows} />
        </DetailBox>
      )}
    </DetailShell>
  );
}
