// What `pnpm seed` and each demo account start with: the six seed jobs, then
// the extras that fill Companies, documents and the Feed.
import type { Scoped } from "@/lib/db/scoped";
import { seedJobs } from "./seed-jobs";
import { seedDemoExtras } from "./seed-extras";
import { DEMO_COMPANIES, DEMO_JOBS } from "./content";

/** Jobs in a seeded copy: the six from seedJobs plus the extras. */
export const DEMO_JOB_COUNT = 6 + DEMO_JOBS.length;
export const DEMO_COMPANY_COUNT = DEMO_COMPANIES.length;

export async function seedDemo(s: Scoped, now = new Date()) {
  await seedJobs(s);
  await seedDemoExtras(s, now);
}
