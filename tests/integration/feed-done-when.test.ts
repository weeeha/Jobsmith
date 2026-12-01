import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { readFeedFixture, stubFetch } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { scanSource } from "@/lib/feed/scan";
import { trackCompany } from "@/lib/feed/sources";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

// The CI half of the milestone's done-when: "a fictional company tracked by its board link shows its
// open and matching roles on Companies, a changed fixture reports one changed role, and a role absent
// from two scans is expired".
const T0 = new Date("2026-12-01T10:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
const GH_URL = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";
const deps = (body: string) => ({
  fetch: stubFetch({ [GH_URL]: { text: body } }),
  now: () => T0,
  rand: () => 0,
});
const input = (now: Date) => ({ trigger: "cron" as const, now, budgetMs: 60_000, maxDetailCalls: 0 });

describe("milestone 16, the CI half of the done-when", () => {
  it("tracks by board link, shows open and matching roles, reports one changed role, expires a role absent from two scans", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "done-when@example.com");
      const s = scoped(db, user.id);
      // Matching: "product designer" titles, minus anything junior.
      await s.profile.upsert({ preferences: { ...DEFAULT_PREFERENCES, titles: ["product designer"], titlesExclude: ["junior"] } });

      const tracked = await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, T0, 100);
      if (!tracked.ok) throw new Error("track failed");
      const board = readFeedFixture("greenhouse-board.json");

      // 1. First scan: the company shows its open and matching roles on Companies.
      const first = await scanSource(s, tracked.data.sourceId, input(T0), deps(board));
      expect(first.ok && first.data).toMatchObject({ outcome: "ok", listed: 5, newItems: 5 });
      const overview = (await loadCompanyOverviews(s, T0)).find((c) => c.name === "Northwind Traders")!;
      expect(overview.tracking).toMatchObject({ openRoles: 5, matchingRoles: 2, reader: "Greenhouse board", health: "ok" });

      // 2. A changed fixture reports one changed role.
      const second = await scanSource(s, tracked.data.sourceId, input(at(6)), deps(readFeedFixture("greenhouse-board-changed.json")));
      expect(second.ok && second.data).toMatchObject({ changedItems: 1, newItems: 0, missingItems: 0 });

      // 3. A role absent from two scans is expired.
      const trimmed = JSON.stringify({ jobs: JSON.parse(board).jobs.filter((job: { id: number }) => job.id !== 4000000002) });
      await scanSource(s, tracked.data.sourceId, input(at(12)), deps(trimmed));
      expect((await s.feedItem.getBySourceExternal(tracked.data.sourceId, "4000000002"))?.state).toBe("new");
      const fourth = await scanSource(s, tracked.data.sourceId, input(at(18)), deps(trimmed));
      expect(fourth.ok && fourth.data.expiredItems).toBe(1);
      expect((await s.feedItem.getBySourceExternal(tracked.data.sourceId, "4000000002"))?.state).toBe("expired");
    } finally {
      await close();
    }
  });
});
