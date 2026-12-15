import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import type { StageFields } from "@/lib/db/scoped/stage";
import { funnelStages } from "@/lib/funnel/labels";
import { loadFunnel } from "@/lib/funnel/load";
import { buildFunnelReport } from "@/lib/funnel/report";
import type { FunnelInput } from "@/lib/funnel/types";

const JOBS = 1000;
const NOW = new Date("2026-11-20T12:00:00Z");
const DAY = 86_400_000;
const REASONS = ["rejected", "withdrawn", "ghosted"] as const;

/**
 * The Funnel page must stay fast with a long search. A wall-clock budget here
 * failed on shared CI runners (201, 264 and 303 ms against 200), so this file
 * measures the two things that make the page slow and that do not depend on
 * the machine:
 *
 * 1. Reads: the loader issues the same number of queries for 1,000 jobs as for
 *    none. A query per job (N+1) fails this exactly, on any runner.
 * 2. Work: the report built from 4x the jobs takes about 4x as long. Linear code
 *    gives a ratio near 4 (sorting and garbage collection make it 4 to 5) and
 *    quadratic code near 16, so the limit of 10 fails on a per-job scan of
 *    every job or stage. Both sizes run in the same process, so the runner's
 *    speed cancels out.
 *
 * The two sizes are timed in turn, run after run, and each keeps its fastest
 * time. Medians taken one size after the other read 3.6 to 8.2 on CI, because
 * the other test workers loaded the runner during one size and not the other;
 * the fastest run of each is the one the other workers disturbed least.
 */
const BASE = 2;
const SCALE = 4;
const MAX_RATIO = 10;
const RUNS = 15;

async function seedJobs(s: Scoped) {
  const companies = [];
  for (let i = 0; i < 100; i += 1) {
    companies.push(await s.company.insert({ name: `Company ${i}`, nameKey: `company-${i}`, tracked: false }));
  }
  const stageRows: StageFields[] = [];
  for (let n = 0; n < JOBS; n += 1) {
    const job = await s.opportunity.insert({
      companyId: companies[n % companies.length].id,
      slug: `perf-${n}`,
      roleTitle: `Designer ${n}`,
      source: (["url", "text", "manual", "feed"] as const)[n % 4],
      needsReview: false,
      dedupeHash: `perf-${n}`,
      currentStageId: null,
    });
    const reached = n % funnelStages().length;
    const start = NOW.getTime() - (10 + (n % 300)) * DAY;
    funnelStages().forEach((k, i) =>
      stageRows.push({
        opportunityId: job.id, kind: k.kind, label: k.label, position: i,
        status: i < reached ? ("done" as const) : ("upcoming" as const),
        enteredAt: i <= reached ? new Date(start + i * 3 * DAY) : null,
        completedAt: i < reached ? new Date(start + (i + 1) * 3 * DAY) : null,
      }),
    );
    if (n % 3 === 0) {
      await s.opportunity.update(job.id, { status: "closed", closedReason: REASONS[n % 3], closedAt: new Date(start + 30 * DAY) });
    }
  }
  for (let i = 0; i < stageRows.length; i += 1000) await s.stage.insertMany(stageRows.slice(i, i + 1000));
}

/** The same rows repeated `times` times under new ids, as if the search were that much longer. */
function repeatInput(input: FunnelInput, times: number): FunnelInput {
  const jobs: FunnelInput["jobs"] = [];
  const stages: FunnelInput["stages"] = [];
  const lastEventAt = new Map<string, Date>();
  const sentKinds: FunnelInput["sentKinds"] = [];
  for (let t = 0; t < times; t += 1) {
    const id = (raw: string) => `${raw}~${t}`;
    for (const job of input.jobs) jobs.push({ ...job, id: id(job.id), companyId: id(job.companyId) });
    for (const st of input.stages) stages.push({ ...st, opportunityId: id(st.opportunityId) });
    for (const [jobId, at] of input.lastEventAt) lastEventAt.set(id(jobId), at);
    for (const row of input.sentKinds) sentKinds.push({ ...row, opportunityId: id(row.opportunityId) });
  }
  return { ...input, jobs, stages, lastEventAt, sentKinds };
}

function timeMs(input: FunnelInput): number {
  const began = performance.now();
  buildFunnelReport(input);
  return performance.now() - began;
}

/** The fastest of RUNS builds of each input, alternating between them so a busy spell slows both. */
function fastestMs(small: FunnelInput, large: FunnelInput): { smallMs: number; largeMs: number } {
  let smallMs = Infinity;
  let largeMs = Infinity;
  for (let i = 0; i < RUNS; i += 1) {
    smallMs = Math.min(smallMs, timeMs(small));
    largeMs = Math.min(largeMs, timeMs(large));
  }
  return { smallMs, largeMs };
}

describe("funnel performance", () => {
  it("with 1,000 jobs the loader reads no more than with none, and the report grows linearly", async () => {
    const { db, client, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "funnel-perf@example.com");
      const empty = await createTestUser(db, "funnel-perf-empty@example.com");
      const s = scoped(db, user.id);
      await seedJobs(s);

      // Count every statement drizzle sends to the database during one load.
      let queries = 0;
      const query = client.query.bind(client);
      client.query = ((...args: Parameters<typeof client.query>) => {
        queries += 1;
        return query(...args);
      }) as typeof client.query;
      const countLoad = async (account: Scoped) => {
        queries = 0;
        const report = await loadFunnel(account, "all", NOW);
        return { report, queries };
      };

      const none = await countLoad(scoped(db, empty.id));
      const full = await countLoad(s);
      expect(none.report.tiles.jobs).toBe(0);
      expect(full.report.tiles.jobs).toBe(JOBS);
      expect(full.report.closes.length).toBeGreaterThan(0);
      expect(full.queries).toBe(none.queries);

      // The report half, from the same rows the loader read.
      const [jobs, stages, lastEventAt, sentKinds] = await Promise.all([
        s.opportunity.listForFunnel(),
        s.stage.listForFunnel(),
        s.event.lastOccurredByOpportunity(),
        s.event.listSentDocumentKinds(),
      ]);
      const base: FunnelInput = { now: NOW, timeZone: "UTC", window: "all", searchStartedOn: null, jobs, stages, lastEventAt, sentKinds };
      // 2,000 and 8,000 jobs: large enough that a GC pause does not decide the median.
      const small = repeatInput(base, BASE);
      const large = repeatInput(base, BASE * SCALE);
      expect(buildFunnelReport(large).tiles.jobs).toBe(JOBS * BASE * SCALE);
      fastestMs(small, large); // warm the JIT before measuring
      const { smallMs, largeMs } = fastestMs(small, large);
      const ratio = largeMs / smallMs;
      console.info(
        `funnel: ${full.queries} queries for ${JOBS} jobs (${none.queries} for none); ` +
          `report ${smallMs.toFixed(1)} ms for ${JOBS * BASE} jobs, ${largeMs.toFixed(1)} ms for ${JOBS * BASE * SCALE}, ratio ${ratio.toFixed(1)}`,
      );
      expect(ratio).toBeLessThan(MAX_RATIO);
    } finally {
      await close();
    }
  }, 120_000);
});
