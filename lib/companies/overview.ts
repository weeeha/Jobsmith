import { docsForTab } from "@/lib/artifacts/tabs";
import type { ArtifactMeta, OpportunitySummary } from "@/lib/db/scoped";
import type { TrackingView } from "@/lib/feed/tracking";
import { initials } from "@/lib/initials";
import { logoUrl } from "./logo-url";

export type CompanyOverviewJob = {
  slug: string;
  roleTitle: string;
  /** The current stage label for an active job, or the word "Closed" for a closed one. */
  stageLabel: string;
  closed: boolean;
};

export type CompanyOverviewDoc = {
  key: string;
  title: string;
  /** The job this document's link points at - see buildCompanyOverviews below. */
  jobSlug: string;
};

/** The company fields the page shows and the Edit company dialog starts from. */
export type CompanyFacts = {
  id: string;
  name: string;
  domain?: string | null;
  careersUrl?: string | null;
  size?: string | null;
  industry?: string | null;
  hq?: string | null;
  notesMd?: string | null;
  summary?: string | null;
  logoAssetId?: string | null;
};

export type CompanyOverview = {
  id: string;
  name: string;
  /** Two letters shown when there is no logo. */
  initials: string;
  logoUrl: string | null;
  summary: string | null;
  /** Industry, headquarters and size, in that order, each only when known. */
  facts: string[];
  /** The editable fields, handed to the Edit company dialog. */
  company: CompanyFacts;
  jobs: CompanyOverviewJob[];
  research: CompanyOverviewDoc[];
  /** The tracking line of a company whose roles are watched; null when it is not tracked. */
  tracking: TrackingView | null;
};

/**
 * Builds the Companies page's per-company view models from three already
 * fetched slices: every company, every one of the signed-in user's
 * opportunities (any status), and, for each company, its latest company-wide
 * shared documents (only ever research, fit briefs or people notes -
 * lib/artifacts/upsert.ts is the only place a company-scoped artifact is
 * created, and it rejects any other kind onto the opportunity instead).
 *
 * Pure and synchronous on purpose: the page's loader does the actual
 * database reads and hands their results in here, which is what makes this
 * function trivial to unit test without a database.
 */
export function buildCompanyOverviews(
  companies: CompanyFacts[],
  opportunities: OpportunitySummary[],
  companyDocuments: Map<string, ArtifactMeta[]>,
  trackingByCompany: Map<string, TrackingView> = new Map(),
): CompanyOverview[] {
  const jobsByCompany = new Map<string, OpportunitySummary[]>();
  for (const opp of opportunities) {
    const existing = jobsByCompany.get(opp.companyId);
    if (existing) {
      existing.push(opp);
    } else {
      jobsByCompany.set(opp.companyId, [opp]);
    }
  }

  return [...companies]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "accent" }))
    .map((company) => {
      const companyJobs = jobsByCompany.get(company.id) ?? [];
      const active = companyJobs.filter((job) => job.status === "active");
      const closed = companyJobs.filter((job) => job.status === "closed");

      const jobs: CompanyOverviewJob[] = [...active, ...closed].map((job) => ({
        slug: job.slug,
        roleTitle: job.roleTitle,
        stageLabel: job.status === "closed" ? "Closed" : job.stage.label,
        closed: job.status === "closed",
      }));

      // A company-scoped artifact is only ever created by pushing against
      // one of the company's own opportunities, so a company with any
      // shared research always has at least one job to link it from.
      // Preferring an active job over a closed one keeps the link pointing
      // somewhere still being worked; once every job is closed, any of them
      // can carry it.
      const linkJob = active[0] ?? closed[0] ?? null;
      const research: CompanyOverviewDoc[] = linkJob
        ? docsForTab(companyDocuments.get(company.id) ?? [], "research").map((doc) => ({
            key: doc.key,
            title: doc.title,
            jobSlug: linkJob.slug,
          }))
        : [];

      const facts = [company.industry, company.hq, company.size].flatMap((value) => (value?.trim() ? [value.trim()] : []));
      return {
        id: company.id,
        name: company.name,
        initials: initials(company.name),
        logoUrl: logoUrl(company.logoAssetId),
        summary: company.summary?.trim() || null,
        facts,
        company: {
          id: company.id,
          name: company.name,
          domain: company.domain ?? null,
          careersUrl: company.careersUrl ?? null,
          size: company.size ?? null,
          industry: company.industry ?? null,
          hq: company.hq ?? null,
          notesMd: company.notesMd ?? null,
          summary: company.summary ?? null,
          logoAssetId: company.logoAssetId ?? null,
        },
        jobs,
        research,
        tracking: trackingByCompany.get(company.id) ?? null,
      };
    });
}
