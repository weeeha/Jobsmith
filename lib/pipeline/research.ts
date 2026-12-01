import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";

export const RESEARCH_ACKNOWLEDGED_TEXT = "Marked as researched.";

/**
 * Records that the person has done their own research for this job, so Home
 * stops saying "No research yet" for an interview. Asking twice writes one
 * event. It lives in lib/pipeline, the one write path for events.
 */
export async function markResearched(
  s: Scoped,
  opportunityId: string,
  now: Date,
): Promise<Result<null, "not_found">> {
  return s.transaction(async (tx) => {
    const opportunity = await tx.opportunity.lockById(opportunityId);
    if (!opportunity) return fail("not_found", "This job no longer exists.");
    const events = await tx.event.listForOpportunity(opportunityId);
    if (!events.some((e) => e.kind === "research_acknowledged")) {
      await tx.event.insert({
        opportunityId,
        kind: "research_acknowledged",
        body: RESEARCH_ACKNOWLEDGED_TEXT,
        occurredAt: now,
      });
    }
    return ok(null);
  });
}
