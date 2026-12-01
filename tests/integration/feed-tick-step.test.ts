import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { readFeedFixture, stubFetch } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { runFeedStep, feedTickStep } from "@/lib/jobs/feed";
import { STEPS } from "@/lib/jobs/tick";
import { trackCompany } from "@/lib/feed/sources";
import type { ScheduleDeps } from "@/lib/feed/schedule";

const NOW = new Date("2026-12-01T10:00:00Z");
const deps = (over: Partial<ScheduleDeps> = {}): ScheduleDeps => ({
  fetch: stubFetch({
    "https://boards-api.greenhouse.io/v1/boards/northwind/jobs": {
      text: JSON.stringify({ jobs: JSON.parse(readFeedFixture("greenhouse-board.json")).jobs.slice(0, 2) }),
    },
  }),
  now: () => NOW,
  rand: () => 0,
  sleep: async () => {},
  scanOff: false,
  ...over,
});

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `tick-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const tracked = await trackCompany(s, { name: "Northwind", link: "https://boards.greenhouse.io/northwind" }, NOW, 100);
  if (!tracked.ok) throw new Error("track failed");
  return { db, close, s, sourceId: tracked.data.sourceId };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("runFeedStep", () => {
  it("runs runDueScans with trigger cron and the budget given less 10 seconds, at most 120", async () => {
    const { db, close, s, sourceId } = await setup();
    try {
      const report = await runFeedStep({ now: NOW, budgetMs: 200_000 }, db, deps());
      expect(report).toMatchObject({ status: "ran", started: 1 });
      expect((await s.scanRun.listForSource(sourceId, 1))[0]!.trigger).toBe("cron");
    } finally {
      await close();
    }
  });

  it("passes min(budget - 10 s, 120 s) down to the pass", async () => {
    const schedule = await import("@/lib/feed/schedule");
    const spy = vi.spyOn(schedule, "runDueScans").mockResolvedValue({ status: "ran", started: 0, skipped: 0, leftDue: 0, scoresReserved: 0, scoresRefused: 0, reports: [] });
    const { db, close } = await setup();
    try {
      await runFeedStep({ now: NOW, budgetMs: 200_000 }, db, deps());
      await runFeedStep({ now: NOW, budgetMs: 50_000 }, db, deps());
      expect(spy.mock.calls.map((c) => c[1].budgetMs)).toEqual([120_000, 40_000]);
      expect(spy.mock.calls[0]![1]).toMatchObject({ trigger: "cron", limits: schedule.FULL_LIMITS });
    } finally {
      await close();
    }
  });

  it("starts nothing when the tick has no budget left", async () => {
    const { db, close } = await setup();
    try {
      const report = await runFeedStep({ now: NOW, budgetMs: 9_000 }, db, deps());
      expect(report.started).toBe(0);
    } finally {
      await close();
    }
  });

  it("returns off when FEED_SCAN is off", async () => {
    const { db, close } = await setup();
    try {
      expect((await runFeedStep({ now: NOW, budgetMs: 60_000 }, db, deps({ scanOff: true }))).status).toBe("off");
    } finally {
      await close();
    }
  });

  it("does not throw when a pass throws", async () => {
    const schedule = await import("@/lib/feed/schedule");
    vi.spyOn(schedule, "runDueScans").mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, close } = await setup();
    try {
      const report = await runFeedStep({ now: NOW, budgetMs: 60_000 }, db, deps());
      expect(report.started).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("feedTickStep", () => {
  it("gives about 50 seconds at the tick's start and less as time passes", async () => {
    const schedule = await import("@/lib/feed/schedule");
    const spy = vi.spyOn(schedule, "runDueScans").mockResolvedValue({ status: "ran", started: 3, skipped: 0, leftDue: 0, scoresReserved: 0, scoresRefused: 0, reports: [] });
    const { db, close } = await setup();
    try {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
      const start = new Date();
      expect(await feedTickStep(db, {}, start)).toBe(3);
      vi.setSystemTime(new Date("2026-12-01T10:00:20Z"));
      await feedTickStep(db, {}, start);
      vi.setSystemTime(new Date("2026-12-01T10:00:55Z"));
      await feedTickStep(db, {}, start);
      expect(spy.mock.calls.map((c) => c[1].budgetMs)).toEqual([50_000, 30_000]);
      // The third call had under 10 seconds left, so no pass ran at all.
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      await close();
    }
  });

  it("is the last step of the tick, after the Hosted steps", () => {
    expect(STEPS.at(-1)?.name).toBe("feedTickStep");
    expect(STEPS.length).toBeGreaterThan(12);
  });
});
