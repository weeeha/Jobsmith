import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { createFakeDriver } from "@/lib/ai/fake";
import { createFakeImageDriver, fakeImageCalls } from "@/lib/illustrate/drivers/fake";
import type { IllustrateDeps } from "@/lib/illustrate/deps";
import { loadJobIllustration } from "@/lib/illustrate/page-load";
import { createOpportunity } from "@/lib/pipeline/create";
import { createTestUser, makeTestDb } from "../helpers/db";

const NOW = new Date("2026-12-01T15:00:00.000Z");

function makeDeps(overrides: Partial<IllustrateDeps> = {}): IllustrateDeps {
  return { ai: createFakeDriver(), image: createFakeImageDriver(), dailyCap: 20, now: () => NOW, ...overrides };
}

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "owner@example.com");
  const s = scoped(db, user.id);
  const created = await createOpportunity(s, {
    companyName: "Northwind Traders",
    roleTitle: "Product Designer",
    postingText: "We build internal tools.",
  });
  if (!created.ok) throw new Error(created.message);
  const opportunity = (await s.opportunity.getById(created.data.id))!;
  return { db, close, s, opportunity };
}

function scheduler() {
  const tasks: Array<() => Promise<void>> = [];
  return { tasks, schedule: (task: () => Promise<void>) => void tasks.push(task) };
}

afterEach(() => {
  fakeImageCalls.length = 0;
  vi.restoreAllMocks();
});

describe("loadJobIllustration", () => {
  it("opens an existing job that has no row: a pending row appears and one run is scheduled", async () => {
    const { s, opportunity, close } = await setup();
    try {
      const { tasks, schedule } = scheduler();
      const data = await loadJobIllustration(s, "slug", opportunity, makeDeps(), schedule);
      expect(data?.status).toBe("pending");
      expect(data?.startedAt).toBe(NOW.getTime());
      expect(tasks).toHaveLength(1);
      expect((await s.illustration.get(opportunity.id, "card"))?.status).toBe("pending");
      await tasks[0]();
      expect((await s.illustration.get(opportunity.id, "card"))?.status).toBe("done");
    } finally {
      await close();
    }
  });

  it("opening twice does not start a second run", async () => {
    const { db, s, opportunity, close } = await setup();
    try {
      const { tasks, schedule } = scheduler();
      const deps = makeDeps();
      await loadJobIllustration(s, "slug", opportunity, deps, schedule);
      const again = await loadJobIllustration(s, "slug", opportunity, deps, schedule);
      expect(again?.status).toBe("pending");
      expect(tasks).toHaveLength(1);
      expect(await db.select().from(schema.illustrationRun)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("starts nothing for a closed job, with drawing off, or at the cap", async () => {
    const { db, s, opportunity, close } = await setup();
    try {
      const { tasks, schedule } = scheduler();
      const off = await loadJobIllustration(s, "slug", opportunity, makeDeps({ ai: null }), schedule);
      expect(off?.status).toBeNull();
      const capped = await loadJobIllustration(s, "slug", opportunity, makeDeps({ dailyCap: 0 }), schedule);
      expect(capped?.status).toBeNull();
      await db
        .update(schema.opportunity)
        .set({ status: "closed", closedAt: new Date(), closedReason: "rejected" } as never)
        .where(eq(schema.opportunity.id, opportunity.id));
      const closed = (await s.opportunity.getById(opportunity.id))!;
      const data = await loadJobIllustration(s, "slug", closed, makeDeps(), schedule);
      expect(data?.status).toBeNull();
      expect(tasks).toHaveLength(0);
      expect(await s.illustration.get(opportunity.id, "card")).toBeNull();
    } finally {
      await close();
    }
  });

  it("sends the last image while a redraw is pending", async () => {
    const { s, opportunity, close } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      await s.illustration.claimPending(opportunity.id, "card", null, t1);
      const row = (await s.illustration.get(opportunity.id, "card"))!;
      await s.illustration.settle(row.id, t1, { status: "done", image: new Uint8Array([1, 2]) });
      await s.illustration.reclaim(opportunity.id, "card", "keep", new Date("2026-12-01T11:00:00Z"));
      const data = await loadJobIllustration(s, "slug", opportunity, makeDeps(), scheduler().schedule);
      expect(data?.status).toBe("pending");
      expect(data?.imageVersion).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("an error in the loader gives the text-only header, not an exception, and logs by name", async () => {
    const { s, opportunity, close } = await setup();
    try {
      vi.spyOn(s.illustration, "get").mockRejectedValue(new TypeError("secret detail"));
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const data = await loadJobIllustration(s, "slug", opportunity, makeDeps(), scheduler().schedule);
      expect(data).toBeUndefined();
      expect(JSON.stringify(error.mock.calls)).toContain("TypeError");
      expect(JSON.stringify(error.mock.calls)).not.toContain("secret detail");
    } finally {
      await close();
    }
  });
});
