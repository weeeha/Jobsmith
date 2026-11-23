import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { shouldScanOnHome } from "@/lib/feed/home-fallback";

const NOW = new Date("2026-12-01T10:00:00Z");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `home-${Math.random().toString(36).slice(2)}@example.com`);
  return { db, close, s: scoped(db, user.id) };
}

describe("shouldScanOnHome", () => {
  it("is true when a source is over 90 minutes overdue and the user had no home run in 15 minutes", async () => {
    const { s, close } = await setup();
    try {
      await seedFeedSource(s, { nextScanAt: minutesAgo(91) });
      expect(await shouldScanOnHome(s, NOW)).toBe(true);
    } finally {
      await close();
    }
  });

  it("is false at 89 minutes overdue and with no sources", async () => {
    const { s, close } = await setup();
    try {
      expect(await shouldScanOnHome(s, NOW)).toBe(false);
      await seedFeedSource(s, { nextScanAt: minutesAgo(89) });
      expect(await shouldScanOnHome(s, NOW)).toBe(false);
    } finally {
      await close();
    }
  });

  it("is false when a home scan_run started 10 minutes ago and true when the last one was 16 minutes ago", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s, { nextScanAt: minutesAgo(120) });
      await s.scanRun.insert({ sourceId: source.id, trigger: "home", startedAt: minutesAgo(10), outcome: "ok" });
      expect(await shouldScanOnHome(s, NOW)).toBe(false);
      const other = await seedFeedSource(s, { nextScanAt: minutesAgo(120) });
      await s.scanRun.insert({ sourceId: other.id, trigger: "home", startedAt: minutesAgo(16), outcome: "ok" });
      // The newest home run over every source of the user is the 10-minute one.
      expect(await shouldScanOnHome(s, NOW)).toBe(false);
    } finally {
      await close();
    }
  });

  it("is true when the only home run was 16 minutes ago; scheduled runs do not count", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s, { nextScanAt: minutesAgo(120) });
      await s.scanRun.insert({ sourceId: source.id, trigger: "home", startedAt: minutesAgo(16), outcome: "ok" });
      await s.scanRun.insert({ sourceId: source.id, trigger: "cron", startedAt: minutesAgo(2), outcome: "ok" });
      expect(await shouldScanOnHome(s, NOW)).toBe(true);
    } finally {
      await close();
    }
  });

  it("ignores disabled, snoozed and unsupported sources, and another user's overdue source", async () => {
    const { s, close, db } = await setup();
    try {
      await seedFeedSource(s, { nextScanAt: minutesAgo(300), enabled: false });
      await seedFeedSource(s, { nextScanAt: minutesAgo(300), snoozedUntil: new Date(NOW.getTime() + 3_600_000) });
      await seedFeedSource(s, { nextScanAt: minutesAgo(300), health: "unsupported" });
      const other = scoped(db, (await createTestUser(db, "home-other@example.com")).id);
      await seedFeedSource(other, { nextScanAt: minutesAgo(300) });
      expect(await shouldScanOnHome(s, NOW)).toBe(false);
    } finally {
      await close();
    }
  });
});
