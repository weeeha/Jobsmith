import { medianOrFew, wholeDays } from "./median";
import { makeConversion, type Conversion, type JobFacts } from "./types";

export const NO_RESPONSE_DAYS = 30;

export type ResponseClass = "responded" | "no_response" | "waiting";

export type ResponseSummary = {
  responded: number;
  noResponse: number;
  waiting: number;
  rate: Conversion;
  medianDays: number | null;
  medianText: string;
  medianCount: number;
};

const DAY_MS = 86_400_000;

function appliedAt(f: JobFacts): Date | null {
  return f.stages.find((st) => st.kind === "applied")?.enteredAt ?? null;
}

/** How an application stands: null when the job never reached Applied. */
export function classifyResponse(f: JobFacts, now: Date, lastEventAt: Map<string, Date>): ResponseClass | null {
  if (f.rank < 1) return null;
  const { job } = f;
  if (f.rank >= 2) return "responded";
  if (job.status === "closed" && job.closedReason === "rejected") return "responded";
  if (job.status === "closed" && job.closedReason === "ghosted") return "no_response";
  if (job.status === "active") {
    const last = lastEventAt.get(job.id) ?? appliedAt(f);
    if (last && now.getTime() - last.getTime() >= NO_RESPONSE_DAYS * DAY_MS) return "no_response";
  }
  return "waiting";
}

/** Days from applying to the first sign of a response, for a job that got one. */
function daysToResponse(f: JobFacts): number | null {
  const applied = appliedAt(f);
  if (!applied) return null;
  if (f.rank >= 2) {
    const appliedPosition = f.stages.find((st) => st.kind === "applied")!.position;
    const later = f.stages.find((st) => st.position > appliedPosition && st.enteredAt);
    return later?.enteredAt ? wholeDays(applied, later.enteredAt) : null;
  }
  if (f.job.status === "closed" && f.job.closedReason === "rejected" && f.job.closedAt) {
    return wholeDays(applied, f.job.closedAt);
  }
  return null;
}

export function responseSummary(facts: JobFacts[], now: Date, lastEventAt: Map<string, Date>): ResponseSummary {
  let responded = 0;
  let noResponse = 0;
  let waiting = 0;
  const days: number[] = [];
  for (const f of facts) {
    const cls = classifyResponse(f, now, lastEventAt);
    if (cls === null) continue;
    if (cls === "responded") {
      responded += 1;
      const d = daysToResponse(f);
      if (d !== null) days.push(d);
    } else if (cls === "no_response") noResponse += 1;
    else waiting += 1;
  }
  const { median: medianDays, text: medianText } = medianOrFew(days);
  return {
    responded,
    noResponse,
    waiting,
    rate: makeConversion(responded, responded + noResponse),
    medianDays,
    medianText,
    medianCount: days.length,
  };
}
