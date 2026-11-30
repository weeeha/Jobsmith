import type { Scoped } from "@/lib/db/scoped";
import { dedupeHash } from "@/lib/intake/dedupe";
import { findActiveDuplicate } from "@/lib/pipeline/duplicates";
import { companyNameKey } from "@/lib/companies/name-key";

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
  // A listing that still carries a merged or renamed company's old name hashes
  // as the company that owns that name now, as findActiveDuplicate does.
  const [companies, aliases] = await Promise.all([s.company.list(), s.companyAlias.listAll()]);
  const nameById = new Map(companies.map((c) => [c.id, c.name]));
  const ownKeys = new Set(companies.map((c) => c.nameKey));
  const aliasName = new Map<string, string>();
  for (const a of aliases) {
    const owner = nameById.get(a.companyId);
    if (owner) aliasName.set(a.nameKey, owner);
  }
  const canonical = (parts: BoardMatchParts): BoardMatchParts => {
    const key = companyNameKey(parts.companyName);
    const name = ownKeys.has(key) ? undefined : aliasName.get(key);
    return name ? { ...parts, companyName: name } : parts;
  };
  return (parts) => byHash.get(dedupeHash(canonical(parts))) ?? byUrl.get(parts.url) ?? null;
}
