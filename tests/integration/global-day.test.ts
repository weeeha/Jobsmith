import { describe, expect, it } from "vitest";
import { makeTestDb } from "../helpers/db";
import { claimCapAlert, globalUsage, returnToGlobalDay, takeFromGlobalDay } from "@/lib/credits/global-day";
import * as schema from "@/lib/db/schema";

const day = "2026-11-10";

describe("global day guard", () => {
  it("takes up to the cap and refuses the step over it without changing the total", async () => {
    const { db, close } = await makeTestDb();
    try {
      expect(await takeFromGlobalDay(db, { day, amount: 100, cap: 150 })).toBe(true);
      expect(await takeFromGlobalDay(db, { day, amount: 60, cap: 150 })).toBe(false);
      expect(await globalUsage(db, day)).toBe(100);
      expect(await takeFromGlobalDay(db, { day, amount: 50, cap: 150 })).toBe(true);
      expect(await globalUsage(db, day)).toBe(150);
    } finally {
      await close();
    }
  });

  it("refuses an amount above the cap on a fresh day and creates no row", async () => {
    const { db, close } = await makeTestDb();
    try {
      expect(await takeFromGlobalDay(db, { day, amount: 11, cap: 10 })).toBe(false);
      expect(await db.select().from(schema.usageDay)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("returns credits but never goes below zero", async () => {
    const { db, close } = await makeTestDb();
    try {
      await takeFromGlobalDay(db, { day, amount: 10, cap: 100 });
      await returnToGlobalDay(db, { day, amount: 4 });
      expect(await globalUsage(db, day)).toBe(6);
      await returnToGlobalDay(db, { day, amount: 99 });
      expect(await globalUsage(db, day)).toBe(0);
      await returnToGlobalDay(db, { day: "2026-01-01", amount: 5 });
      expect(await globalUsage(db, "2026-01-01")).toBe(0);
    } finally {
      await close();
    }
  });

  it("four parallel takes of 40 against a cap of 100 give exactly two", async () => {
    const { db, close } = await makeTestDb();
    try {
      const results = await Promise.all(
        [1, 2, 3, 4].map(() => takeFromGlobalDay(db, { day, amount: 40, cap: 100 })),
      );
      expect(results.filter(Boolean)).toHaveLength(2);
      expect(await globalUsage(db, day)).toBe(80);
    } finally {
      await close();
    }
  });

  it("claims the cap alert once a day", async () => {
    const { db, close } = await makeTestDb();
    try {
      expect(await claimCapAlert(db, day)).toBe(true);
      expect(await claimCapAlert(db, day)).toBe(false);
      expect(await claimCapAlert(db, "2026-11-11")).toBe(true);
      await takeFromGlobalDay(db, { day, amount: 5, cap: 10 });
      expect(await globalUsage(db, day)).toBe(5);
    } finally {
      await close();
    }
  });
});
