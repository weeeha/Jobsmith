import { hardFilters, type HardFilter } from "@/lib/fit/hard-filters";
import type { Preferences } from "@/lib/preferences/schema";
import type { WorkMode } from "@/lib/pipeline/values";

export type ItemFacts = {
  roleTitle: string;
  location: string | null;
  workMode: WorkMode | null;
  compMin: number | null;
  compMax: number | null;
  compCurrency: string | null;
};

// The stored filter result of one item: what the scheduler and alerts query.
// A fact the item lacks is "not checked" and passes, as on the fit card.
export function itemFilter(facts: ItemFacts, preferences: Preferences): { pass: boolean; failed: HardFilter[] } {
  const result = hardFilters(facts, preferences);
  return { pass: result.pass, failed: result.failed };
}
