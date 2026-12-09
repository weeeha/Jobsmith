import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { loadFunnel, loadFunnelFacts } from "@/lib/funnel/load";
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

describe("loadFunnelFacts", () => {
  it("returns the cohort the report was counted from, with a title row for every job in it", async () => {
    const { s, close } = await setup();
    try {
      await seedFunnelSearch(s);
      const all = await loadFunnelFacts(s, "all", FUNNEL_NOW);
      expect(all.facts).toHaveLength(all.report.tiles.jobs);
      expect(all.facts).toHaveLength(12);
      expect(all.now).toBe(FUNNEL_NOW);
      const titles = await s.opportunity.listForReports();
      const known = new Set(titles.map((t) => t.id));
      expect(all.facts.every((f) => known.has(f.job.id))).toBe(true);
      expect(titles.map((t) => t.roleTitle).sort()).toContain("Product Designer 12");
      // A narrower window narrows both together.
      const recent = await loadFunnelFacts(s, "90d", FUNNEL_NOW);
      expect(recent.facts).toHaveLength(recent.report.tiles.jobs);
      expect(recent.facts.length).toBeLessThanOrEqual(12);
      // A repeated key reads like one unknown value: the default window.
      expect((await loadFunnelFacts(s, ["nope", "all"], FUNNEL_NOW)).report.window).toBe("90d");
    } finally {
      await close();
    }
  });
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
