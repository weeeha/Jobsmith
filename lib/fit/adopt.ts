import type { Scoped } from "@/lib/db/scoped";
import type { StoredFit } from "./stored";

/**
 * Copies a feed item's score onto a job the item just became, so the card does
 * not score twice. Never overwrites a done score. True when a row changed.
 */
export async function adoptFit(
  s: Scoped,
  opportunityId: string,
  from: { score: number; fit: StoredFit },
): Promise<boolean> {
  return s.opportunity.adoptFitIfNotDone(opportunityId, { fitScore: from.score, fit: from.fit });
}
