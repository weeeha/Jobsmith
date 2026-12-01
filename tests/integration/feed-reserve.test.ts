import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";

async function setup(withProfile = true) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `reserve-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  if (withProfile) await s.profile.upsert({});
  return { s, close };
}

describe("reserveFeedScore", () => {
  it("increments while under the cap on the same day and refuses at the cap", async () => {
    const { s, close } = await setup();
    try {
      expect(await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 2 })).toBe(true);
      expect(await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 2 })).toBe(true);
      expect(await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 2 })).toBe(false);
      expect(await s.profile.feedScoreUsage()).toEqual({ day: "2026-12-01", count: 2 });
    } finally {
      await close();
    }
  });

  it("resets to 1 on a new day", async () => {
    const { s, close } = await setup();
    try {
      await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 2 });
      await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 2 });
      expect(await s.profile.reserveFeedScore({ day: "2026-12-02", cap: 2 })).toBe(true);
      expect(await s.profile.feedScoreUsage()).toEqual({ day: "2026-12-02", count: 1 });
    } finally {
      await close();
    }
  });

  it("cap 0 always refuses, even on a new day", async () => {
    const { s, close } = await setup();
    try {
      expect(await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 0 })).toBe(false);
      expect(await s.profile.reserveFeedScore({ day: "2026-12-02", cap: 0 })).toBe(false);
    } finally {
      await close();
    }
  });

  it("two concurrent reservations one below the cap: exactly one wins", async () => {
    const { s, close } = await setup();
    try {
      await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 3 });
      await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 3 });
      const results = await Promise.all([
        s.profile.reserveFeedScore({ day: "2026-12-01", cap: 3 }),
        s.profile.reserveFeedScore({ day: "2026-12-01", cap: 3 }),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect((await s.profile.feedScoreUsage()).count).toBe(3);
    } finally {
      await close();
    }
  });

  it("needs a profile row: no row, no reservation", async () => {
    const { s, close } = await setup(false);
    try {
      expect(await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 5 })).toBe(false);
    } finally {
      await close();
    }
  });

  it("releaseFeedScore gives one back", async () => {
    const { s, close } = await setup();
    try {
      await s.profile.reserveFeedScore({ day: "2026-12-01", cap: 5 });
      await s.profile.releaseFeedScore("2026-12-01");
      expect((await s.profile.feedScoreUsage()).count).toBe(0);
    } finally {
      await close();
    }
  });
});
