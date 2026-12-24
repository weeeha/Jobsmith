import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Every page under app/, for the axe sweep (axe-routes.spec.ts). A route with
 * a `[param]` in `path` is filled from the data the spec seeds: `[slug]` with
 * the job, `[id]` with a library item, a company or a debrief, `[itemId]` with a Feed role. tests/unit/a11y-routes.test.ts fails
 * when a page.tsx has no entry here, so a new page cannot skip axe.
 */
export type Route = {
  path: string;
  /** The page file, relative to the repository root. */
  file: string;
  /** Query string for a page that is empty without it. */
  query?: string;
  /** Needs the seeded job (its slug fills `[slug]`). */
  needsJob?: boolean;
  /** Needs the prep fixture pushed to the seeded job (its answer bank). */
  needsBank?: boolean;
  /** Needs one library item (its id fills `[id]`). */
  needsLibraryItem?: boolean;
  /** Needs a job document with two versions (the compare page of a job document). */
  needsJobDocVersions?: boolean;
  /** Needs a company document with two versions (its company id fills `[id]`). */
  needsCompanyDocVersions?: boolean;
  /** Needs one debrief on the seeded job (its id fills `[id]`). */
  needsDebrief?: boolean;
  /** Needs one Feed role on the account (its id fills `[itemId]`); skipped with a note when there is none. */
  needsFeedItem?: boolean;
  /** Needs another account's id (the admin detail page); only the hosted suite visits it. */
  needsAccount?: boolean;
  /** Reachable without a session. */
  public?: boolean;
  /** Only exists with this env flag on: the sweep on the unhosted server skips it, the hosted suite covers it. */
  requiresFlag?: string;
};

export const BANK_DOC = "job%3Aanswers-full";

export const ROUTES: Route[] = [
  { path: "/login", file: "app/(auth)/login/page.tsx", public: true },
  { path: "/setup", file: "app/(auth)/setup/page.tsx", public: true },
  { path: "/offline", file: "app/offline/page.tsx", public: true },
  { path: "/signup", file: "app/(auth)/signup/page.tsx", public: true, requiresFlag: "HOSTED" },
  { path: "/verify-email", file: "app/(auth)/verify-email/page.tsx", public: true, requiresFlag: "HOSTED" },
  { path: "/privacy", file: "app/(public)/privacy/page.tsx", public: true, requiresFlag: "HOSTED" },
  { path: "/terms", file: "app/(public)/terms/page.tsx", public: true, requiresFlag: "HOSTED" },
  { path: "/reset-password", file: "app/(auth)/reset-password/page.tsx", public: true, requiresFlag: "HOSTED" },
  // Billing pages: present only with HOSTED on and a billing provider set.
  { path: "/pricing", file: "app/(public)/pricing/page.tsx", public: true, requiresFlag: "HOSTED" },
  { path: "/settings/plan", file: "app/(app)/settings/plan/page.tsx", requiresFlag: "HOSTED" },
  { path: "/dev/billing/checkout", file: "app/dev/billing/checkout/page.tsx", query: "session=cs_fake_none", requiresFlag: "HOSTED" },
  // Development only: the page answers 404 in the production build the sweep runs against.
  { path: "/dev/primitives", file: "app/dev/primitives/page.tsx", requiresFlag: "development" },
  { path: "/", file: "app/(app)/page.tsx" },
  { path: "/board", file: "app/(app)/board/page.tsx" },
  { path: "/board/table", file: "app/(app)/board/table/page.tsx" },
  { path: "/board/calendar", file: "app/(app)/board/calendar/page.tsx" },
  { path: "/companies", file: "app/(app)/companies/page.tsx" },
  { path: "/feed", file: "app/(app)/feed/page.tsx" },
  { path: "/feed/[itemId]", file: "app/(app)/feed/[itemId]/page.tsx", needsFeedItem: true },
  { path: "/feed/sources", file: "app/(app)/feed/sources/page.tsx" },
  { path: "/reports", file: "app/(app)/reports/page.tsx" },
  // One page file, six reports: each id is listed so the sweep opens them all.
  { path: "/reports/stages", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/reports/added", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/reports/response", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/reports/time", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/reports/outcomes", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/reports/companies", file: "app/(app)/reports/[report]/page.tsx" },
  { path: "/preferences", file: "app/(app)/preferences/page.tsx" },
  { path: "/settings", file: "app/(app)/settings/page.tsx" },
  { path: "/welcome", file: "app/(app)/welcome/page.tsx" },
  // The owner's pages: a 404 for everyone else, and absent when HOSTED is off.
  { path: "/admin", file: "app/(app)/admin/page.tsx", requiresFlag: "HOSTED" },
  { path: "/admin/users", file: "app/(app)/admin/users/page.tsx", requiresFlag: "HOSTED" },
  { path: "/admin/users/[id]", file: "app/(app)/admin/users/[id]/page.tsx", needsAccount: true, requiresFlag: "HOSTED" },
  { path: "/me", file: "app/(app)/me/page.tsx" },
  { path: "/library", file: "app/(app)/library/page.tsx" },
  { path: "/library/[id]", file: "app/(app)/library/[id]/page.tsx", needsLibraryItem: true },
  { path: "/library/drill", file: "app/(app)/library/drill/page.tsx" },
  { path: "/library/quick-fire", file: "app/(app)/library/quick-fire/page.tsx" },
  { path: "/jobs/[slug]", file: "app/(app)/jobs/[slug]/page.tsx", needsJob: true },
  { path: "/jobs/[slug]/drill", file: "app/(app)/jobs/[slug]/drill/page.tsx", needsJob: true, needsBank: true, query: `doc=${BANK_DOC}&n=3` },
  { path: "/jobs/[slug]/listen", file: "app/(app)/jobs/[slug]/listen/page.tsx", needsJob: true, needsBank: true, query: `doc=${BANK_DOC}` },
  { path: "/jobs/[slug]/quick-fire", file: "app/(app)/jobs/[slug]/quick-fire/page.tsx", needsJob: true, needsBank: true, query: `doc=${BANK_DOC}` },
  { path: "/jobs/[slug]/compare", file: "app/(app)/jobs/[slug]/compare/page.tsx", needsJob: true, needsJobDocVersions: true },
  { path: "/jobs/[slug]/debrief/new", file: "app/(app)/jobs/[slug]/debrief/new/page.tsx", needsJob: true },
  { path: "/jobs/[slug]/debrief/[id]", file: "app/(app)/jobs/[slug]/debrief/[id]/page.tsx", needsJob: true, needsDebrief: true },
  { path: "/companies/[id]/compare", file: "app/(app)/companies/[id]/compare/page.tsx", needsCompanyDocVersions: true },
  // Say it out loud: Start, Listen, and the five practice pages of one [page] file, each by name
  // so an unknown page (a 404) never counts as reached.
  { path: "/speak", file: "app/(speak)/speak/page.tsx" },
  { path: "/speak/listen", file: "app/(speak)/speak/listen/page.tsx" },
  { path: "/speak/words", file: "app/(speak)/speak/[page]/page.tsx" },
  { path: "/speak/phrases", file: "app/(speak)/speak/[page]/page.tsx" },
  { path: "/speak/fixes", file: "app/(speak)/speak/[page]/page.tsx" },
  { path: "/speak/sentences", file: "app/(speak)/speak/[page]/page.tsx" },
  { path: "/speak/long", file: "app/(speak)/speak/[page]/page.tsx" },
];

/** Routes whose page file is missing (a flag-gated or later milestone's page): skipped by name. */
export function missingRoutes(root = process.cwd()): Route[] {
  return ROUTES.filter((r) => !existsSync(path.join(root, r.file)));
}
