import type { Scoped } from "@/lib/db/scoped";
import { fitBand, FIT_BAND_WORDS, type FitBand } from "@/lib/fit/bands";
import type { Preferences } from "@/lib/preferences/schema";
import type { WorkMode } from "@/lib/pipeline/values";
import { itemFilter } from "@/lib/feed/filter";

export const NEW_ROLES_LIMIT = 5;

export type NewRoleRow = {
  id: string;
  roleTitle: string;
  companyId: string | null;
  companyName: string;
  location: string | null;
  workMode: WorkMode | null;
  fitScore: number | null;
  band: FitBand | null;
  bandWords: string | null;
};
export type NewRolesCard = { items: NewRoleRow[]; total: number; lastCheck: Date | null };

// Home's "New roles" card (spec 5.7): up to 5 new primary items that pass the filters and come
// from sources that are not snoozed, scored before unscored, then newest. Null when the user has no
// enabled source, so Home stays about prep for anyone who never tracks a company.
export async function loadNewRoles(s: Scoped, now: Date, preferences: Preferences): Promise<NewRolesCard | null> {
  const sources = await s.feedSource.list();
  const enabled = sources.filter((src) => src.enabled);
  if (enabled.length === 0) return null;
  const lastCheck = enabled.reduce<Date | null>((best, src) => (src.lastScanAt && (!best || src.lastScanAt > best) ? src.lastScanAt : best), null);

  const rows = (await s.feedItem.listForFeed(["new"]))
    .filter((item) => item.duplicateOfId === null)
    .filter((item) => item.snoozedUntil === null || item.snoozedUntil.getTime() <= now.getTime())
    .filter((item) => itemFilter(item, preferences).pass);
  rows.sort((a, b) => {
    if ((a.fitScore === null) !== (b.fitScore === null)) return a.fitScore === null ? 1 : -1;
    if (a.fitScore !== null && b.fitScore !== null && a.fitScore !== b.fitScore) return b.fitScore - a.fitScore;
    return (b.postedAt ?? b.firstSeenAt).getTime() - (a.postedAt ?? a.firstSeenAt).getTime() || a.id.localeCompare(b.id);
  });

  const items = rows.slice(0, NEW_ROLES_LIMIT).map((item) => {
    const band = item.fitScore === null ? null : fitBand(item.fitScore, preferences.scoreThreshold);
    return {
      id: item.id,
      roleTitle: item.roleTitle,
      companyId: item.companyId,
      companyName: item.companyName,
      location: item.location,
      workMode: item.workMode,
      fitScore: item.fitScore,
      band,
      bandWords: band ? FIT_BAND_WORDS[band] : null,
    };
  });
  return { items, total: rows.length, lastCheck };
}
