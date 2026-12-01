import { OPPORTUNITY_SOURCES, type OpportunitySource } from "@/lib/pipeline/values";
import { classifyResponse } from "./response";
import { makeConversion, type Conversion, type JobFacts, type SentDocumentRow } from "./types";

export type RateRow = { key: string; label: string; applied: number; responded: number; noResponse: number; rate: Conversion };

export const SOURCE_LABELS: Record<OpportunitySource, string> = {
  url: "Link",
  text: "Pasted text",
  manual: "Added by hand",
  feed: "Feed",
};

type Group = { key: string; label: string; facts: JobFacts[] };

function rateRows(groups: Group[], now: Date, lastEventAt: Map<string, Date>): RateRow[] {
  const rows: RateRow[] = [];
  for (const g of groups) {
    let applied = 0;
    let responded = 0;
    let noResponse = 0;
    for (const f of g.facts) {
      const cls = classifyResponse(f, now, lastEventAt);
      if (cls === null) continue;
      applied += 1;
      if (cls === "responded") responded += 1;
      else if (cls === "no_response") noResponse += 1;
    }
    if (applied === 0) continue;
    rows.push({ key: g.key, label: g.label, applied, responded, noResponse, rate: makeConversion(responded, responded + noResponse) });
  }
  return rows;
}

/** Response rate by where the job came from. A source with no applied job is left out. */
export function responseBySource(facts: JobFacts[], now: Date, lastEventAt: Map<string, Date>): RateRow[] {
  const groups = OPPORTUNITY_SOURCES.map((source) => ({
    key: source,
    label: SOURCE_LABELS[source],
    facts: facts.filter((f) => f.job.source === source),
  }));
  return rateRows(groups, now, lastEventAt);
}

/** Response rate for jobs that recorded a CV as sent against the rest. A cover letter never counts. */
export function responseByCv(facts: JobFacts[], now: Date, lastEventAt: Map<string, Date>, sent: SentDocumentRow[]): RateRow[] {
  const withCv = new Set(sent.filter((row) => row.kind === "cv").map((row) => row.opportunityId));
  const groups: Group[] = [
    { key: "cv", label: "CV recorded as sent", facts: facts.filter((f) => withCv.has(f.job.id)) },
    { key: "none", label: "No CV recorded", facts: facts.filter((f) => !withCv.has(f.job.id)) },
  ];
  return rateRows(groups, now, lastEventAt);
}
