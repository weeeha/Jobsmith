import { describe, expect, it } from "vitest";
import { scoped } from "@/lib/db/scoped";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { globalUsage } from "@/lib/credits/global-day";
import { grantCredits, rollPeriodIfDue } from "@/lib/credits/ledger";

const meter = dbMeter({ globalCap: () => 100_000 });

async function account(s: Awaited<ReturnType<typeof seedCredits>>["s"]) {
  const a = await s.creditAccount.get();
  return [a?.allowance, a?.bonus];
}

describe("dbMeter.refund", () => {
  it("mirrors the debit rows and restores both buckets", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f1@example.com", { allowance: 8, bonus: 4, plan: "plus" });
      const res = await meter.reserve(db, { userId, task: "question_bank", now: T0 });
      if (!res.ok) throw new Error("reserve failed");
      expect(await account(s)).toEqual([0, 0]);
      const refunded = await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: T0 });
      expect(refunded).toMatchObject({ ok: true, data: { refunded: 12 } });
      expect(await account(s)).toEqual([8, 4]);
      const rows = await s.creditLedger.listByReservation(res.data.reservationId);
      const mirrors = rows.filter((r) => r.kind === "refund");
      expect(mirrors.map((r) => [r.bucket, r.delta])).toEqual([["bonus", 4], ["allowance", 8]]);
      const debitPeriods = new Set(rows.filter((r) => r.kind === "debit").map((r) => r.periodId));
      expect(new Set(mirrors.map((r) => r.periodId))).toEqual(debitPeriods);
      expect(await globalUsage(db, "2026-11-10")).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("a second refund changes nothing, an unknown reservation is not_found, and a generation id finds the rows", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f2@example.com", { allowance: 10 });
      const gen = await s.generation.insert({ task: "tailored_cv" });
      const res = await meter.reserve(db, { userId, task: "tailored_cv", generationId: gen.id, now: T0 });
      if (!res.ok) throw new Error("reserve failed");
      const first = await meter.refund(db, { userId, ref: { generationId: gen.id }, now: T0 });
      expect(first).toMatchObject({ ok: true, data: { refunded: 6 } });
      const rowsAfterFirst = (await s.creditLedger.listAll()).length;
      const second = await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: T0 });
      expect(second).toMatchObject({ ok: true, data: { refunded: 0 } });
      expect((await s.creditLedger.listAll()).length).toBe(rowsAfterFirst);
      expect(await meter.refund(db, { userId, ref: { reservationId: crypto.randomUUID() }, now: T0 })).toMatchObject({
        ok: false,
        code: "not_found",
      });
      expect(await account(s)).toEqual([10, 0]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("takes the credits back off the day of the debit, not today's", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId } = await seedCredits(db, "f3@example.com", { allowance: 10 });
      const res = await meter.reserve(db, { userId, task: "fit_brief", now: new Date("2026-11-10T23:59:00Z") });
      if (!res.ok) throw new Error("reserve failed");
      expect(await globalUsage(db, "2026-11-10")).toBe(4);
      await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: new Date("2026-11-11T00:01:00Z") });
      expect(await globalUsage(db, "2026-11-10")).toBe(0);
      expect(await globalUsage(db, "2026-11-11")).toBe(0);
    } finally {
      await close();
    }
  });

  it("after a period roll the allowance part goes to bonus and the new allowance is unchanged", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f4@example.com", { allowance: 6, plan: "free" });
      const res = await meter.reserve(db, { userId, task: "tailored_cv", now: T0 });
      if (!res.ok) throw new Error("reserve failed");
      // The free period ends and rolls before the failed run is refunded.
      const later = new Date("2026-12-20T00:00:00Z");
      expect(await db.transaction((tx) => rollPeriodIfDue(scoped(tx, s.userId), later))).toBe(true);
      const rolled = await s.creditAccount.get();
      expect(rolled?.periodId).not.toBe(res.data.reservationId);
      await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: later });
      expect(await account(s)).toEqual([0, 6]);
      const mirror = (await s.creditLedger.listByReservation(res.data.reservationId)).find((r) => r.kind === "refund");
      expect(mirror?.bucket).toBe("bonus");
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("after a comp the allowance part still returns to allowance", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f5@example.com", { allowance: 6, plan: "plus" });
      const res = await meter.reserve(db, { userId, task: "tailored_cv", now: T0 });
      if (!res.ok) throw new Error("reserve failed");
      await grantCredits(s, { bucket: "bonus", amount: 20, kind: "comp", ref: "admin:1", actor: "admin", now: T0 });
      await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: T0 });
      expect(await account(s)).toEqual([6, 20]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("settles a TTS batch: keeps what was spoken and returns the rest, bonus first", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f6@example.com", { allowance: 10, bonus: 5, plan: "plus" });
      const res = await meter.reserve(db, { userId, task: "tts", units: 5000, now: T0 });
      expect(res.ok && res.data.credits).toBe(15);
      if (!res.ok) throw new Error("reserve failed");
      expect(await account(s)).toEqual([0, 0]);
      const r = await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, keepCredits: 12, now: T0 });
      expect(r).toMatchObject({ ok: true, data: { refunded: 3 } });
      expect(await account(s)).toEqual([0, 3]);
      await assertLedgerMatchesBalance(db);
      // A later settle with the same figure adds nothing.
      expect(await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, keepCredits: 12, now: T0 })).toMatchObject({ data: { refunded: 0 } });
      // keepCredits 0 returns what is still out.
      expect(await meter.refund(db, { userId, ref: { reservationId: res.data.reservationId }, now: T0 })).toMatchObject({ data: { refunded: 12 } });
      expect(await account(s)).toEqual([10, 5]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("keepCredits 15 of 15 refunds nothing and keepCredits 0 refunds everything", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "f7@example.com", { allowance: 10, bonus: 5, plan: "plus" });
      const a = await meter.reserve(db, { userId, task: "tts", units: 5000, now: T0 });
      if (!a.ok) throw new Error("reserve failed");
      expect(await meter.refund(db, { userId, ref: { reservationId: a.data.reservationId }, keepCredits: 15, now: T0 })).toMatchObject({ data: { refunded: 0 } });
      expect(await account(s)).toEqual([0, 0]);
      expect(await meter.refund(db, { userId, ref: { reservationId: a.data.reservationId }, keepCredits: 0, now: T0 })).toMatchObject({ data: { refunded: 15 } });
      expect(await account(s)).toEqual([10, 5]);
    } finally {
      await close();
    }
  });
});
