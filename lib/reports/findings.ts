import type { CloseRow } from "@/lib/funnel/closes";
import type { CompanyRow } from "@/lib/funnel/companies";
import { daysText } from "@/lib/funnel/median";
import { weakestStep } from "@/lib/funnel/reach";
import type { FunnelReport } from "@/lib/funnel/report";
import { weeksAtGoal, type Bar } from "@/lib/funnel/weekly";
import type { StageKind } from "@/lib/pipeline/kinds";
import { CLOSED_REASONS, type ClosedReason } from "@/lib/pipeline/values";

/** The one reading a card leads with: a short figure and the words that say what it counts. */
export type Finding = { figure: string; text: string };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Leads with the weakest step once a step has enough jobs to judge; before that, with how many saved jobs were applied to. */
export function stagesFinding(report: FunnelReport): Finding {
  const weakest = weakestStep(report.reached);
  if (weakest?.row.conversion) {
    const { num, den } = weakest.row.conversion;
    return { figure: `${num} of ${den}`, text: `moved from ${weakest.from.label.toLowerCase()} to ${weakest.row.label.toLowerCase()}, the weakest step so far` };
  }
  const { jobs, applied, offers } = report.tiles;
  const offer = offers === 0 ? "none reached an offer yet" : `${offers} reached an offer`;
  return { figure: `${applied} of ${jobs}`, text: `saved ${plural(jobs, "job was", "jobs were")} applied to, and ${offer}` };
}

/** `bars` are the recent weeks, oldest first; the last one is this week. */
export function addedFinding(bars: Bar[], goal: number | null = null): Finding {
  const total = bars.reduce((sum, bar) => sum + bar.count, 0);
  const thisWeek = bars.length === 0 ? 0 : bars[bars.length - 1].count;
  if (goal === null) return { figure: String(thisWeek), text: `this week, ${total} in the last ${bars.length} weeks` };
  const gap = thisWeek - goal;
  const against = gap === 0 ? "right on" : gap > 0 ? `${gap} over` : `${-gap} short of`;
  return { figure: String(thisWeek), text: `this week, ${against} the goal of ${goal}` };
}

/** The line under the weekly chart: how often the goal was met, or that none is set. */
export function goalFoot(bars: Bar[], goal: number | null): string {
  if (goal === null) return "No weekly goal set";
  return `Met the goal of ${goal} in ${weeksAtGoal(bars, goal)} of the last ${bars.length} weeks`;
}

export function responseFinding(report: FunnelReport): Finding {
  const { rate, waiting } = report.response;
  if (rate.den > 0) return { figure: `${rate.num} of ${rate.den}`, text: `${plural(rate.den, "application", "applications")} got a reply` };
  if (waiting > 0) return { figure: String(waiting), text: `${plural(waiting, "application is", "applications are")} still waiting for a reply` };
  return { figure: "0", text: "applications so far" };
}

export function timeFinding(report: FunnelReport): Finding {
  const applied = report.stageDays.find((row) => row.kind === "applied");
  if (applied && applied.median !== null) return { figure: daysText(applied.median), text: "median wait after applying" };
  const known = report.stageDays.find((row) => row.median !== null);
  if (known && known.median !== null) return { figure: daysText(known.median), text: `median time in ${known.label}` };
  return { figure: "Too few", text: "jobs to tell how long a stage takes" };
}

export function outcomesFinding(report: FunnelReport): Finding {
  const closed = report.closes.reduce((sum, row) => sum + row.total, 0);
  const jobs = report.tiles.jobs;
  return { figure: `${closed} of ${jobs}`, text: `${plural(jobs, "job is", "jobs are")} closed` };
}

export function companiesFinding(report: FunnelReport): Finding {
  const count = report.companies.length;
  return { figure: String(count), text: count === 1 ? "company" : "companies, most days active first" };
}

const REASON_VERBS: Record<ClosedReason, string> = {
  rejected: "Rejected",
  withdrawn: "Withdrew",
  ghosted: "Ghosted",
  declined: "Declined",
  accepted: "Accepted",
};

function closedWhere(kind: StageKind, label: string): string {
  if (kind === "saved") return "before applying";
  if (kind === "applied") return "after applying";
  return `at ${label.toLowerCase()}`;
}

export type CloseLine = { key: string; label: string; count: number };

/** One line per reason and stage, such as "Ghosted after applying", most jobs first. */
export function closeLines(closes: CloseRow[]): CloseLine[] {
  const lines: CloseLine[] = [];
  for (const row of closes) {
    for (const reason of CLOSED_REASONS) {
      const count = row.reasons[reason];
      if (!count) continue;
      lines.push({ key: `${row.kind}-${reason}`, label: `${REASON_VERBS[reason]} ${closedWhere(row.kind, row.label)}`, count });
    }
  }
  // A stable sort keeps the stage order among equal counts.
  return lines.sort((a, b) => b.count - a.count);
}

/** The companies a card shows: most days active first, then by name. */
export function topCompanies(rows: CompanyRow[], limit: number): CompanyRow[] {
  return [...rows].sort((a, b) => b.daysActive - a.daysActive || a.name.localeCompare(b.name)).slice(0, limit);
}
