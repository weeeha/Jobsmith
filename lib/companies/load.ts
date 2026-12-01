import type { ArtifactMeta, Scoped } from "@/lib/db/scoped";
import { canCheckNow } from "@/lib/feed/sources";
import { trackingView, type TrackingView } from "@/lib/feed/tracking";
import { buildCompanyOverviews, type CompanyOverview } from "./overview";

/**
 * The Companies page's loader: reads every company, every opportunity (any
 * status) and each company's latest shared documents through the scoped
 * helpers, then hands them to buildCompanyOverviews to shape into the
 * page's view model. Kept separate from that pure function so the grouping
 * logic itself needs no database to test.
 */
export async function loadCompanyOverviews(s: Scoped, now: Date = new Date()): Promise<CompanyOverview[]> {
  const companies = await s.company.list();
  const opportunities = await s.opportunity.listSummaries("all");

  const companyDocuments = new Map<string, ArtifactMeta[]>(
    await Promise.all(
      companies.map(async (company) => [company.id, await s.artifact.listLatestForCompany(company.id)] as const),
    ),
  );

  // Tracking: the enabled company sources, with their matching counts.
  const [sources, matching, profile] = await Promise.all([
    s.feedSource.list(),
    s.feedItem.countMatchingBySource(),
    s.profile.get(),
  ]);
  const timeZone = profile?.timezone ?? "UTC";
  const trackingByCompany = new Map<string, TrackingView>();
  for (const source of sources) {
    if (source.kind !== "company" || !source.enabled || !source.companyId) continue;
    const company = companies.find((c) => c.id === source.companyId);
    if (!company || !company.tracked) continue;
    trackingByCompany.set(
      company.id,
      trackingView({
        source,
        company,
        matchingRoles: matching.get(source.id) ?? 0,
        canCheckNow: await canCheckNow(s, source.id, now),
        timeZone,
      }),
    );
  }

  return buildCompanyOverviews(companies, opportunities, companyDocuments, trackingByCompany);
}
