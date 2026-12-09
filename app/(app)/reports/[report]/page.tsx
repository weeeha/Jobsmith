import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  AddedDetail, CompaniesDetail, OutcomesDetail, ResponseDetail, StagesDetail, TimeDetail, type DetailProps,
} from "@/components/reports/details";
import { saveWeeklyGoalAction } from "../actions";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadFunnelFacts } from "@/lib/funnel/load";
import { REPORT_TITLES, type ReportId, isReportId } from "@/lib/reports/ids";

const DETAILS: Record<ReportId, (props: DetailProps) => React.ReactNode> = {
  stages: StagesDetail,
  added: AddedDetail,
  response: ResponseDetail,
  time: TimeDetail,
  outcomes: OutcomesDetail,
  companies: CompaniesDetail,
};

// Only these list jobs by name, so only they read the titles.
const LISTS_JOBS: ReportId[] = ["stages", "added", "time", "outcomes"];

export async function generateMetadata({ params }: PageProps<"/reports/[report]">): Promise<Metadata> {
  const { report } = await params;
  return { title: isReportId(report) ? REPORT_TITLES[report] : "Reports" };
}

export default async function ReportPage({ params, searchParams }: PageProps<"/reports/[report]">) {
  const user = await requireUser();
  const { report } = await params;
  if (!isReportId(report)) notFound();
  const query = await searchParams;
  const s = scopedFor(user.id);
  const [data, titles] = await Promise.all([
    loadFunnelFacts(s, query.window, new Date()),
    LISTS_JOBS.includes(report) ? s.opportunity.listForReports() : Promise.resolve([]),
  ]);
  const Detail = DETAILS[report];
  return <Detail data={data} titles={titles} params={query} goalAction={saveWeeklyGoalAction} />;
}
