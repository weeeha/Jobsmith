// What `pnpm seed` and each demo account start with: the companies, then the
// jobs, then the research, speaking ticks and Feed.
import type { Scoped } from "@/lib/db/scoped";
import { companyTasks, jobTasks, restTasks } from "./seed-extras";
import { runTasks } from "./run-tasks";
import { SEED_JOBS } from "./seed-jobs";
import { DEMO_COMPANIES, DEMO_JOBS } from "./content";

/** Jobs in a seeded copy: the six seed jobs plus the extras. */
export const DEMO_JOB_COUNT = SEED_JOBS.length + DEMO_JOBS.length;
export const DEMO_COMPANY_COUNT = DEMO_COMPANIES.length;

/**
 * A copy takes several hundred small queries, and a visitor waits for all of
 * them, so jobs are written side by side. One less than the connection pool
 * holds (lib/db/client.ts), so other requests on the instance still get one.
 */
const SEED_CONCURRENCY = 4;

export async function seedDemo(s: Scoped, now = new Date()) {
  await runTasks(companyTasks(s, now), SEED_CONCURRENCY);
  // Research, speaking ticks and the Feed hang on companies, never on a job.
  await runTasks([...jobTasks(s, now), ...(await restTasks(s, now))], SEED_CONCURRENCY);
}
