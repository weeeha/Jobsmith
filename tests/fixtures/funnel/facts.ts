import type { ReportJobRow } from "@/lib/db/scoped";
import { selectCohort } from "@/lib/funnel/cohort";
import type { FunnelFacts } from "@/lib/funnel/load";
import { buildFunnelReport } from "@/lib/funnel/report";
import type { FunnelWindow } from "@/lib/funnel/types";
import { buildFunnelInput, FUNNEL_NOW, FUNNEL_SPECS, FUNNEL_TZ } from "./search";

/**
 * The twelve fixture jobs as a report page receives them. `only` keeps just
 * those job numbers, so a test can build a search with nothing applied or
 * with no jobs at all.
 */
export function buildFunnelFacts(window: FunnelWindow, only?: number[]): FunnelFacts {
  const input = buildFunnelInput(window);
  if (only) {
    const keep = new Set(only.map((n) => `j${n}`));
    input.jobs = input.jobs.filter((job) => keep.has(job.id));
    input.stages = input.stages.filter((stage) => keep.has(stage.opportunityId));
    input.sentKinds = input.sentKinds.filter((sent) => keep.has(sent.opportunityId));
  }
  return { report: buildFunnelReport(input), facts: selectCohort(input), lastEventAt: input.lastEventAt, timeZone: FUNNEL_TZ, now: FUNNEL_NOW, weeklyGoal: null };
}

/** One title row per fixture job, as `opportunity.listForReports()` returns them. */
export function fixtureTitles(): ReportJobRow[] {
  return FUNNEL_SPECS.map((spec) => ({ id: `j${spec.n}`, slug: `product-designer-${spec.n}`, roleTitle: `Product Designer ${spec.n}` }));
}
