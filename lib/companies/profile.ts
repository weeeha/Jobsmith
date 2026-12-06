import type { Scoped } from "@/lib/db/scoped";
import type { FeedItemRow } from "@/lib/db/scoped/feed-item";
import { docsForTab } from "@/lib/artifacts/tabs";
import { fitBand, type FitBand } from "@/lib/fit/bands";
import { loadFitProfile } from "@/lib/fit/profile";
import type { PersonRole } from "@/lib/pipeline/values";
import type { CompanyOverview } from "./overview";
import { loadCompanyPage, type CompanyPageData } from "./page";

export type ProfileOpenRole = {
  id: string;
  roleTitle: string;
  location: string | null;
  firstSeenAt: Date;
  /** Not opened in the Feed yet. */
  isNew: boolean;
  fit: { score: number; band: FitBand } | null;
};

export type ProfileJob = {
  slug: string;
  roleTitle: string;
  /** The current stage, or "Closed · Rejected" for a closed job. */
  stageLabel: string;
  closed: boolean;
  addedAt: Date;
  appliedAt: Date | null;
};

export type ProfilePerson = {
  id: string;
  name: string;
  title: string | null;
  /** The role shown for the person at company level; null when they are on no job. */
  role: PersonRole | null;
  notesMd: string | null;
  linkedinUrl: string | null;
};

export type ProfileDoc = {
  key: string;
  title: string;
  updatedAt: Date;
  /** The job whose Research tab opens the document; see buildCompanyOverviews. */
  jobSlug: string;
};

/** The review summary the user saved for a company; see the company table's review columns. */
export type ProfileReview = {
  summaryMd: string;
  /** Out of 5, one decimal; null when the user saved no rating. */
  rating: number | null;
  source: string | null;
  checkedAt: Date | null;
};

/** Everything the company profile panel shows, for one company. */
export type CompanyProfile = {
  /** Name, logo, description, editable fields and tracking, as on the company's card. */
  overview: CompanyOverview;
  /** The company's own site as a link target; null when unknown or not a web address. */
  websiteUrl: string | null;
  notesMd: string | null;
  /** Null when there is no summary text: the Reviews tab then shows its empty state. */
  review: ProfileReview | null;
  openRoles: ProfileOpenRole[];
  jobs: ProfileJob[];
  people: ProfilePerson[];
  research: ProfileDoc[];
};

/**
 * A person's role lives on their link to a job, so someone on several jobs
 * can hold several roles. The profile shows one: the first of theirs in this
 * order, which puts the people who decide ahead of the people who help.
 */
export const COMPANY_ROLE_ORDER: readonly PersonRole[] = ["hiring_manager", "recruiter", "referrer", "interviewer", "other"];

export function profileReview(company: {
  reviewSummaryMd: string | null;
  reviewRating: number | null;
  reviewSource: string | null;
  reviewCheckedAt: Date | null;
}): ProfileReview | null {
  const summaryMd = company.reviewSummaryMd?.trim();
  if (!summaryMd) return null;
  return {
    summaryMd,
    rating: company.reviewRating,
    source: company.reviewSource?.trim() || null,
    checkedAt: company.reviewCheckedAt,
  };
}

export function companyRole(roles: readonly PersonRole[]): PersonRole | null {
  return COMPANY_ROLE_ORDER.find((role) => roles.includes(role)) ?? null;
}

/** A stored website ("acme.example" or a full address) as an http(s) link, or null. */
export function websiteHref(domain: string | null | undefined): string | null {
  const text = domain?.trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

type FeedSlice = Pick<FeedItemRow, "id" | "roleTitle" | "location" | "firstSeenAt" | "state" | "goneAt" | "duplicateOfId" | "fitScore">;

/**
 * Shapes the profile from slices that are already loaded. Pure, so it is
 * tested without a database; loadCompanyProfile below does the reads.
 *
 * Open roles are the Feed's new or seen items that are still listed (a
 * duplicate of another item is left out, as everywhere in Feed), best fit
 * first, then newest.
 */
export function buildCompanyProfile(
  overview: CompanyOverview,
  page: Pick<CompanyPageData, "company" | "jobs" | "people" | "documents">,
  feedItems: FeedSlice[],
  scoreThreshold: number,
): CompanyProfile {
  const openRoles: ProfileOpenRole[] = feedItems
    .filter((item) => item.duplicateOfId === null && item.goneAt === null && (item.state === "new" || item.state === "seen"))
    .map((item) => ({
      id: item.id,
      roleTitle: item.roleTitle,
      location: item.location,
      firstSeenAt: item.firstSeenAt,
      isNew: item.state === "new",
      fit: item.fitScore === null ? null : { score: item.fitScore, band: fitBand(item.fitScore, scoreThreshold) },
    }))
    .sort((a, b) => {
      if (a.fit && b.fit && a.fit.score !== b.fit.score) return b.fit.score - a.fit.score;
      if ((a.fit === null) !== (b.fit === null)) return a.fit === null ? 1 : -1;
      return b.firstSeenAt.getTime() - a.firstSeenAt.getTime() || a.id.localeCompare(b.id);
    });

  const jobSlugByKey = new Map(overview.research.map((doc) => [doc.key, doc.jobSlug]));
  const research: ProfileDoc[] = docsForTab(page.documents, "research").flatMap((doc) => {
    const jobSlug = jobSlugByKey.get(doc.key);
    return jobSlug ? [{ key: doc.key, title: doc.title, updatedAt: doc.updatedAt, jobSlug }] : [];
  });

  return {
    overview,
    websiteUrl: websiteHref(page.company.domain),
    notesMd: page.company.notesMd?.trim() || null,
    review: profileReview(page.company),
    openRoles,
    jobs: page.jobs.map((job) => ({
      slug: job.slug,
      roleTitle: job.roleTitle,
      stageLabel: job.stageLabel,
      closed: job.status === "closed",
      addedAt: job.addedAt,
      appliedAt: job.appliedAt,
    })),
    people: page.people.map(({ person, jobs }) => ({
      id: person.id,
      name: person.name,
      title: person.title,
      role: companyRole(jobs.map((job) => job.role)),
      notesMd: person.notesMd?.trim() || null,
      linkedinUrl: person.linkedinUrl,
    })),
    research,
  };
}

/**
 * The profile panel's loader. Takes the company's overview, which the
 * Companies page has already built, and adds what only the panel shows:
 * people, the Feed's open roles and job dates. Null for an unknown id or
 * another user's company.
 */
export async function loadCompanyProfile(s: Scoped, overview: CompanyOverview): Promise<CompanyProfile | null> {
  const [page, feedItems, fitProfile] = await Promise.all([
    loadCompanyPage(s, overview.id),
    s.feedItem.listByCompany(overview.id),
    loadFitProfile(s),
  ]);
  if (!page) return null;
  return buildCompanyProfile(overview, page, feedItems, fitProfile.preferences.scoreThreshold);
}
