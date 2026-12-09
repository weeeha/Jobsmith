import type { FunnelWindow } from "@/lib/funnel/types";

/** The six reports, in the order the dashboard shows them. Each id is the last part of its address. */
export const REPORT_IDS = ["stages", "added", "response", "time", "outcomes", "companies"] as const;
export type ReportId = (typeof REPORT_IDS)[number];

export const REPORT_TITLES: Record<ReportId, string> = {
  stages: "How far jobs got",
  added: "Applications per week",
  response: "Who replied",
  time: "Days in each stage",
  outcomes: "Where jobs closed",
  companies: "By company",
};

export function isReportId(value: string): value is ReportId {
  return (REPORT_IDS as readonly string[]).includes(value);
}

/** The dashboard's address for a window. */
export function reportsHref(window: FunnelWindow): string {
  return `/reports?window=${window}`;
}

/** A report's address. The window always travels with it; `query` adds the page's own controls. */
export function reportHref(id: ReportId, window: FunnelWindow, query: Record<string, string> = {}): string {
  const params = new URLSearchParams({ window, ...query });
  return `/reports/${id}?${params.toString()}`;
}
