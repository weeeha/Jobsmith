import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import type { StageFields } from "@/lib/db/scoped/stage";
import { STAGE_KINDS } from "@/lib/pipeline/kinds";
import { loadFunnel } from "@/lib/funnel/load";

const JOBS = 1000;
const NOW = new Date("2026-11-20T12:00:00Z");
const DAY = 86_400_000;
const REASONS = ["rejected", "withdrawn", "ghosted"] as const;

describe("funnel performance", () => {
  it("with 1,000 jobs the loader and report take under 200 ms", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "funnel-perf@example.com");
      const s = scoped(db, user.id);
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
        const reached = n % STAGE_KINDS.length;
        const start = NOW.getTime() - (10 + (n % 300)) * DAY;
        STAGE_KINDS.forEach((k, i) =>
          stageRows.push({
            opportunityId: job.id, kind: k.kind, label: k.defaultLabel, position: i,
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

      await loadFunnel(s, "all", NOW); // warm the connection
      const began = performance.now();
      const report = await loadFunnel(s, "all", NOW);
      const took = performance.now() - began;
      expect(report.tiles.jobs).toBe(JOBS);
      expect(report.closes.length).toBeGreaterThan(0);
      // Check `uptime` first: above 50 a timing failure is unproven.
      console.info(`funnel load of ${JOBS} jobs: ${took.toFixed(0)} ms`);
      expect(took).toBeLessThan(200);
    } finally {
      await close();
    }
  }, 120_000);
});
