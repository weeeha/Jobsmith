import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { readFeedFixture, stubFetch, type StubRoute } from "../helpers/feed";
import { readFixture } from "../helpers/intake";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import { runDueScans, FULL_LIMITS } from "@/lib/feed/schedule";
import { trackCompany } from "@/lib/feed/sources";
import { saveFeedItem } from "@/lib/feed/save";
import { loadNewRoles } from "@/lib/attention/new-roles";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

// The CI half of milestone 17's done-when: "a role from a tracked company reaches the board from
// Home in two taps with its score on the card, and with the cap set to 2, a scan of 5 passing
// roles makes exactly 2 model calls".
const T0 = new Date("2026-12-01T10:00:00Z");
const BOARD = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";
const routes = (): Record<string, StubRoute> => ({
  [BOARD]: { text: readFeedFixture("greenhouse-board.json") },
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${BOARD}/400000000${n}`, { text: readFixture("greenhouse-job.json") } as StubRoute])),
});

describe("milestone 17, the CI half of the done-when", () => {
  it("with scoresPerDay 2, a scan of 5 passing roles makes exactly 2 model calls, and the role added from Home carries its score", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "done-when-17@example.com")).id);
      await seedProfile(s, { preferences: DEFAULT_PREFERENCES });
      await s.profile.upsert({ feed: { scoresPerDay: 2 } });
      const tracked = await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, T0, 100);
      if (!tracked.ok) throw new Error("track failed");

      const ai = createFakeDriver();
      const fit = { ai, now: () => T0 };
      const fetch = stubFetch(routes());
      const report = await runDueScans(
        db,
        { now: T0, budgetMs: 120_000, trigger: "cron", limits: FULL_LIMITS },
        { fetch, now: () => T0, rand: () => 0, sleep: async () => {}, scanOff: false, fit },
      );
      expect(report).toMatchObject({ status: "ran", started: 1, scoresReserved: 2, scoresRefused: 1 });

      // Exactly two model calls; two items done, three capped.
      expect(ai.calls.filter((c) => c.task === "score_fit")).toHaveLength(2);
      const items = await s.feedItem.listBySource(tracked.data.sourceId);
      expect(items).toHaveLength(5);
      expect(items.filter((i) => i.fitStatus === "done")).toHaveLength(2);
      expect(items.filter((i) => i.fitStatus === "capped")).toHaveLength(3);

      // Home shows scored roles first, with their score; adding one carries the score to the job.
      const card = (await loadNewRoles(s, T0, DEFAULT_PREFERENCES))!;
      expect(card.items).toHaveLength(5);
      expect(card.items.slice(0, 2).every((i) => i.fitScore !== null)).toBe(true);
      const first = card.items[0]!;
      const saved = await saveFeedItem(s, first.id, { fetch, fit, now: () => T0 });
      if (!saved.ok) throw new Error("save failed");
      expect(saved.data).toMatchObject({ kind: "created", scoreJob: false });
      const job = (await s.opportunity.getBySlug(saved.data.slug))!;
      expect(job).toMatchObject({ source: "feed", fitStatus: "done", fitScore: first.fitScore });
      // Saving a role does not spend the feed cap or make another model call.
      expect(ai.calls.filter((c) => c.task === "score_fit")).toHaveLength(2);
      expect((await s.profile.feedScoreUsage()).count).toBe(2);
    } finally {
      await close();
    }
  });
});
