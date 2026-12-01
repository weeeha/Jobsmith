import type { Scoped } from "@/lib/db/scoped";

export type OpenRole = { id: string; roleTitle: string; location: string | null; url: string; firstSeenAt: Date; state: "new" | "seen" };
export type RoleHistoryRow = {
  id: string;
  roleTitle: string;
  firstSeenAt: Date;
  goneAt: Date | null;
  state: "new" | "seen" | "saved" | "dismissed" | "expired";
  jobSlug: string | null;
};

/**
 * Feed's roles for one company, read through the scoped helper and never
 * written here. Open roles are new or seen and still listed; the history is
 * every retained role. A duplicate of another item is left out, as everywhere
 * in Feed.
 */
export async function loadOpenRoles(
  s: Scoped,
  companyId: string,
): Promise<{ open: OpenRole[]; history: RoleHistoryRow[]; tracked: boolean }> {
  const company = await s.company.getById(companyId);
  if (!company) return { open: [], history: [], tracked: false };

  const items = (await s.feedItem.listByCompany(company.id)).filter((i) => i.duplicateOfId === null);
  const slugs = new Map<string, string>();
  for (const id of new Set(items.map((i) => i.opportunityId).filter((x): x is string => x !== null))) {
    const job = await s.opportunity.getById(id);
    if (job) slugs.set(id, job.slug);
  }

  const open: OpenRole[] = items
    .filter((i) => (i.state === "new" || i.state === "seen") && i.goneAt === null)
    .map((i) => ({ id: i.id, roleTitle: i.roleTitle, location: i.location, url: i.url, firstSeenAt: i.firstSeenAt, state: i.state as "new" | "seen" }));
  const history: RoleHistoryRow[] = items.map((i) => ({
    id: i.id,
    roleTitle: i.roleTitle,
    firstSeenAt: i.firstSeenAt,
    goneAt: i.goneAt,
    state: i.state,
    jobSlug: i.state === "saved" && i.opportunityId ? (slugs.get(i.opportunityId) ?? null) : null,
  }));
  return { open, history, tracked: company.tracked };
}
