import type { Scoped } from "@/lib/db/scoped";
import { dedupeHash } from "@/lib/intake/dedupe";
import { findActiveDuplicate } from "@/lib/pipeline/duplicates";

export type BoardMatchParts = { companyName: string; roleTitle: string; location: string | null; url: string };
export type BoardMatch = { id: string; slug: string } | null;

// An item is on the board when an active job has the same dedupe hash, or the
// job's source link is the item's link (spec 5.4). Closed jobs never match: a
// closed match leaves the item new, since applying again later is legitimate.
export async function boardMatch(s: Scoped, parts: BoardMatchParts): Promise<BoardMatch> {
  const byHash = await findActiveDuplicate(s, parts);
  if (byHash) return byHash;
  return s.opportunity.findActiveBySourceUrl(parts.url);
}

// The same rule for a whole listing: the board is read twice, then every entry is a map lookup.
export async function boardIndex(s: Scoped): Promise<(parts: BoardMatchParts) => BoardMatch> {
  const [active, withLinks] = await Promise.all([s.opportunity.listActiveForDedupe(), s.opportunity.listActiveSourceUrls()]);
  const byHash = new Map<string, { id: string; slug: string }>();
  for (const row of active) {
    const hash = dedupeHash({ companyName: row.companyName, roleTitle: row.roleTitle, location: row.location });
    // listActiveForDedupe is newest first; findActiveDuplicate takes the first match, so keep the first.
    if (!byHash.has(hash)) byHash.set(hash, { id: row.id, slug: row.slug });
  }
  const byUrl = new Map<string, { id: string; slug: string }>();
  for (const row of withLinks) if (!byUrl.has(row.sourceUrl)) byUrl.set(row.sourceUrl, { id: row.id, slug: row.slug });
  return (parts) => byHash.get(dedupeHash(parts)) ?? byUrl.get(parts.url) ?? null;
}
