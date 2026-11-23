import type { Scoped } from "@/lib/db/scoped";
import type { Preferences } from "@/lib/preferences/schema";
import { itemFilter } from "./filter";

// Saving Preferences reruns the filters over the user's open items (new and seen); saved,
// dismissed and expired items keep what they had. Only a changed result is written.
export async function refilterOpenItems(s: Scoped, preferences: Preferences, _now: Date): Promise<{ updated: number }> {
  let updated = 0;
  for (const item of await s.feedItem.listOpen()) {
    const result = itemFilter(item, preferences);
    const same = result.pass === item.filterPass && result.failed.join(",") === [...item.filterFailed].join(",");
    if (same) continue;
    await s.feedItem.updateFilterResult(item.id, result.pass, result.failed);
    updated += 1;
  }
  return { updated };
}
