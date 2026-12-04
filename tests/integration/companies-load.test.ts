import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity, FIXTURE_NOW } from "../helpers/opportunity-fixture";
import { closeOpportunity } from "@/lib/pipeline/close";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { trackCompany, stopTracking } from "@/lib/feed/sources";
import { seedFeedItem } from "../helpers/feed";

describe("loadCompanyOverviews", () => {
  it("gives a company's active job, closed job and shared research as one view model", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner@example.com");
      const s = scoped(db, user.id);

      const active = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" });
      const closed = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Support Engineer" });
      await closeOpportunity(s, closed.id, "rejected", FIXTURE_NOW);

      const activeRow = await s.opportunity.getById(active.id);
      const companyId = activeRow!.companyId;
      await s.artifact.insert({
        opportunityId: null,
        companyId,
        stageId: null,
        key: "recon",
        version: 1,
        kind: "research",
        title: "Company recon",
        bodyMd: "# Recon",
        contentHash: "seed-hash",
        sourceHash: "seed-hash",
        origin: "pushed",
      });

      const overviews = await loadCompanyOverviews(s);

      expect(overviews).toHaveLength(1);
      const [company] = overviews;
      expect(company.name).toBe("Acme Robotics");
      expect(company.jobs).toEqual([
        { slug: active.slug, roleTitle: "Product Designer", stageLabel: "Saved", closed: false },
        { slug: closed.slug, roleTitle: "Support Engineer", stageLabel: "Closed", closed: true },
      ]);
      expect(company.research).toEqual([{ key: "recon", title: "Company recon", jobSlug: active.slug }]);
      expect(company.tracking).toBeNull();
    } finally {
      await close();
    }
  });

  it("returns an empty list for a user with no companies", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "empty@example.com");
      const s = scoped(db, user.id);
      expect(await loadCompanyOverviews(s)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("excludes another user's companies", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice@example.com");
      const bob = await createTestUser(db, "bob@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      await seedOpportunity(a, { companyName: "Acme Robotics", roleTitle: "Product Designer" });
      expect(await loadCompanyOverviews(b)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("an untracked company has tracking null and a tracked company carries its counts", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "tracked@example.com");
      const s = scoped(db, user.id);
      await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" });
      const tracked = await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, FIXTURE_NOW, 100);
      if (!tracked.ok) throw new Error("track failed");
      await s.feedSource.update(tracked.data.sourceId, { listedCount: 5, lastScanAt: FIXTURE_NOW });
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "a", state: "new", filterPass: true });
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "b", state: "seen", filterPass: true });
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "c", state: "new", filterPass: false });
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "d", state: "new", filterPass: true, goneAt: FIXTURE_NOW });
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "e", state: "dismissed", filterPass: true });

      const overviews = await loadCompanyOverviews(s, FIXTURE_NOW);
      const acme = overviews.find((c) => c.name === "Acme Robotics")!;
      const northwind = overviews.find((c) => c.name === "Northwind Traders")!;
      expect(acme.tracking).toBeNull();
      expect(northwind.tracking).toMatchObject({
        sourceId: tracked.data.sourceId,
        reader: "Greenhouse board",
        openRoles: 5,
        matchingRoles: 2,
        health: "ok",
        healthLine: null,
        canCheckNow: true,
      });
      // A stopped company is no longer tracked.
      await stopTracking(s, tracked.data.companyId);
      expect((await loadCompanyOverviews(s, FIXTURE_NOW)).find((c) => c.name === "Northwind Traders")!.tracking).toBeNull();
    } finally {
      await close();
    }
  });
});
