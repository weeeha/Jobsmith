import type { FunnelJobRow, FunnelStageRow, SentDocumentRow } from "@/lib/db/scoped";

export type { FunnelJobRow, FunnelStageRow, SentDocumentRow };

export type FunnelWindow = "search" | "90d" | "all";

/** A count over a denominator, with the label the page shows. */
export type Conversion = { num: number; den: number; label: string };

/** Below this many jobs a percentage says too much, so the page shows "3 of 7". */
export const MIN_PERCENT_DENOMINATOR = 10;

export function makeConversion(num: number, den: number): Conversion {
  const label = den >= MIN_PERCENT_DENOMINATOR ? `${Math.round((num / den) * 100)}%` : `${num} of ${den}`;
  return { num, den, label };
}

export type FunnelInput = {
  now: Date;
  timeZone: string;
  window: FunnelWindow;
  searchStartedOn: string | null;
  jobs: FunnelJobRow[];
  stages: FunnelStageRow[];
  lastEventAt: Map<string, Date>;
  sentKinds: SentDocumentRow[];
};

/** One cohort job with its stages in column order, its start and how far it got. */
export type JobFacts = {
  job: FunnelJobRow;
  stages: FunnelStageRow[];
  startedAt: Date;
  rank: number;
};
