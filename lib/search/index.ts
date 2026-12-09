// The search popup's data and matching. Pure, so it is tested without a database or a browser.

export type SearchJob = {
  slug: string;
  roleTitle: string;
  companyName: string;
  /** The current stage of an active job, or "Closed". */
  stageLabel: string;
  closed: boolean;
};

export type SearchCompany = {
  id: string;
  name: string;
  /** How many of the user's jobs are at this company. */
  jobCount: number;
};

export type SearchPage = { id: string; label: string; href: string };

/** `pages` are pages that depend on the user's settings, such as Say it out loud while it is on. */
export type SearchIndex = { jobs: SearchJob[]; companies: SearchCompany[]; pages: SearchPage[] };

export type SearchResult = {
  /** Unique across the three groups; also the option's element id suffix. */
  key: string;
  kind: "job" | "company" | "page";
  title: string;
  /** A second fact beside the title: the company of a job. */
  detail: string | null;
  /** A short trailing note: the stage of a job, the job count of a company. */
  note: string | null;
  href: string;
};

export type SearchGroups = { jobs: SearchResult[]; companies: SearchResult[]; pages: SearchResult[] };

type JobRow = { slug: string; roleTitle: string; companyName: string; companyId: string; status: string; stage: { label: string } };

export function buildSearchIndex(companies: { id: string; name: string }[], jobs: JobRow[], pages: SearchPage[] = []): SearchIndex {
  const active = jobs.filter((job) => job.status !== "closed");
  const closed = jobs.filter((job) => job.status === "closed");
  return {
    // Active jobs first: with nothing typed, the popup lists what is being worked on.
    jobs: [...active, ...closed].map((job) => ({
      slug: job.slug,
      roleTitle: job.roleTitle,
      companyName: job.companyName,
      stageLabel: job.status === "closed" ? "Closed" : job.stage.label,
      closed: job.status === "closed",
    })),
    companies: companies.map((company) => ({
      id: company.id,
      name: company.name,
      jobCount: jobs.filter((job) => job.companyId === company.id).length,
    })),
    pages,
  };
}

// Lower case, accents folded ("Zürich" is found by "zurich").
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// 0 when the text starts with the query, 1 when one of its words does, 2 when the words are
// only somewhere inside it, null when a word of the query is missing.
function rank(haystack: string, lead: string, tokens: string[], whole: string): number | null {
  if (!tokens.every((token) => haystack.includes(token))) return null;
  if (lead.startsWith(whole)) return 0;
  if (lead.split(/[^a-z0-9]+/).some((word) => word.startsWith(tokens[0]))) return 1;
  return 2;
}

function best<T>(rows: T[], score: (row: T) => number | null, limit: number): T[] {
  return rows
    .map((row, order) => ({ row, order, score: score(row) }))
    .filter((entry): entry is { row: T; order: number; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.row);
}

const jobResult = (job: SearchJob): SearchResult => ({
  key: `job-${job.slug}`,
  kind: "job",
  title: job.roleTitle,
  detail: job.companyName,
  note: job.stageLabel,
  href: `/jobs/${job.slug}`,
});

const companyResult = (company: SearchCompany): SearchResult => ({
  key: `company-${company.id}`,
  kind: "company",
  title: company.name,
  detail: null,
  note: company.jobCount === 1 ? "1 job" : `${company.jobCount} jobs`,
  href: `/companies?company=${company.id}`,
});

const pageResult = (page: SearchPage): SearchResult => ({ key: `page-${page.id}`, kind: "page", title: page.label, detail: null, note: null, href: page.href });

export const SEARCH_LIMITS = { jobs: 6, companies: 4, pages: 4 } as const;

/**
 * What the popup lists for a query. With nothing typed: the first jobs and
 * companies, no pages. Otherwise every word of the query must appear in a
 * job's role or company, a company's name, or a page's name.
 */
export function searchResults(index: SearchIndex, appPages: SearchPage[], query: string): SearchGroups {
  const pages = [...appPages, ...index.pages];
  const whole = fold(query).trim().replace(/\s+/g, " ");
  if (whole === "") {
    return {
      jobs: index.jobs.slice(0, SEARCH_LIMITS.jobs).map(jobResult),
      companies: index.companies.slice(0, SEARCH_LIMITS.companies).map(companyResult),
      pages: [],
    };
  }
  const tokens = whole.split(" ");
  return {
    jobs: best(
      index.jobs,
      (job) => {
        const score = rank(fold(`${job.roleTitle} ${job.companyName}`), fold(job.roleTitle), tokens, whole);
        // A closed job ranks after an open one that matches equally well.
        return score === null ? null : score * 2 + (job.closed ? 1 : 0);
      },
      SEARCH_LIMITS.jobs,
    ).map(jobResult),
    companies: best(index.companies, (company) => rank(fold(company.name), fold(company.name), tokens, whole), SEARCH_LIMITS.companies).map(companyResult),
    pages: best(pages, (page) => rank(fold(page.label), fold(page.label), tokens, whole), SEARCH_LIMITS.pages).map(pageResult),
  };
}

export function flatResults(groups: SearchGroups): SearchResult[] {
  return [...groups.jobs, ...groups.companies, ...groups.pages];
}
