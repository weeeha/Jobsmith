import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { loadFunnel } from "@/lib/funnel/load";
import { buildFunnelReport } from "@/lib/funnel/report";
import { saveSearchStartedOn } from "@/lib/profile";
import { buildFunnelInput, FUNNEL_NOW, seedFunnelSearch } from "../fixtures/funnel/search";

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `funnel-load-${Math.random().toString(36).slice(2)}@example.com`);
  return { s: scoped(db, user.id), close };
}

// Company ids are database ids, so the comparison leaves them out.
const withoutIds = (report: ReturnType<typeof buildFunnelReport>) => ({
  ...report,
  companies: report.companies.map((row) => ({ ...row, companyId: "" })),
});

describe("loadFunnel", () => {
  it("over the seeded search deep-equals the pure report on every section", async () => {
    const { s, close } = await setup();
    try {
      await seedFunnelSearch(s);
      const loaded = await loadFunnel(s, "all", FUNNEL_NOW);
      const pure = buildFunnelReport(buildFunnelInput("all"));
      expect(withoutIds(loaded).tiles).toEqual(pure.tiles);
      expect(loaded.reached).toEqual(pure.reached);
      expect(loaded.stageDays).toEqual(pure.stageDays);
      expect(loaded.response).toEqual(pure.response);
      expect(loaded.weekly).toEqual(pure.weekly);
      expect(loaded.responseBySource).toEqual(pure.responseBySource);
      expect(loaded.responseByCv).toEqual(pure.responseByCv);
      expect(loaded.closes).toEqual(pure.closes);
      expect(withoutIds(loaded).companies).toEqual(withoutIds(pure).companies);
    } finally {
      await close();
    }
  });

  it("an unknown window falls back to the default and a start date after every job gives an empty cohort", async () => {
    const { s, close } = await setup();
    try {
      await seedFunnelSearch(s);
      expect((await loadFunnel(s, "nonsense", FUNNEL_NOW)).window).toBe("90d");
      const saved = await saveSearchStartedOn(s, "2026-11-19", FUNNEL_NOW);
      expect(saved.ok).toBe(true);
      const report = await loadFunnel(s, undefined, FUNNEL_NOW);
      expect(report.window).toBe("search");
      expect(report.searchStartedOn).toBe("2026-11-19");
      expect(report.tiles.jobs).toBe(0);
      expect((await loadFunnel(s, "all", FUNNEL_NOW)).tiles.jobs).toBe(12);
    } finally {
      await close();
    }
  });
});
