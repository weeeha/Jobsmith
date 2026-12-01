import type { Scoped } from "@/lib/db/scoped";
import { dedupeHash, type DedupeParts } from "@/lib/intake/dedupe";
import { resolveCompany } from "@/lib/companies/match";

// A typed name that is a company's alias hashes as that company's own name.
async function canonical(s: Scoped, parts: DedupeParts): Promise<DedupeParts> {
  const match = await resolveCompany(s, parts.companyName);
  return match ? { ...parts, companyName: match.company.name } : parts;
}

export async function findActiveDuplicate(s: Scoped, parts: DedupeParts): Promise<{ id: string; slug: string } | null> {
  const hash = dedupeHash(await canonical(s, parts));
  const rows = await s.opportunity.listActiveForDedupe();
  const match = rows.find(
    (row) => dedupeHash({ companyName: row.companyName, roleTitle: row.roleTitle, location: row.location }) === hash,
  );
  return match ? { id: match.id, slug: match.slug } : null;
}

/** The newest closed job with the same dedupe hash, or null. */
export async function findClosedDuplicate(s: Scoped, parts: DedupeParts): Promise<{ id: string; slug: string } | null> {
  const hash = dedupeHash(await canonical(s, parts));
  const rows = await s.opportunity.listClosedForDedupe();
  const match = rows.find(
    (row) => dedupeHash({ companyName: row.companyName, roleTitle: row.roleTitle, location: row.location }) === hash,
  );
  return match ? { id: match.id, slug: match.slug } : null;
}
