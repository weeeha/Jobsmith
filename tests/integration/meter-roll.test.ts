import { describe, expect, it } from "vitest";
import { scoped } from "@/lib/db/scoped";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { endTrialIfDue } from "@/lib/billing/state";
import { rollPeriodIfDue } from "@/lib/credits/ledger";

const meter = dbMeter({ globalCap: () => 100_000 });
const afterTrial = new Date("2026-11-25T10:00:00Z");

describe("period roll", () => {
  it("a trial past its end becomes free, expires the allowance, keeps bonus and starts a free period", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "t1@example.com", { allowance: 37, bonus: 5 });
      const before = await s.creditAccount.get();
      const changed = await db.transaction((tx) => endTrialIfDue(scoped(tx, s.userId), afterTrial));
      expect(changed).toBe(true);
      void userId;
      const sub = await s.subscription.get();
      expect([sub?.plan, sub?.status]).toEqual(["free", "none"]);
      const account = await s.creditAccount.get();
      expect([account?.allowance, account?.bonus]).toEqual([0, 5]);
      expect(account?.periodId).not.toBe(before?.periodId);
      expect(account?.periodStart).toEqual(afterTrial);
      expect(account?.periodEnd.toISOString()).toBe("2026-12-25T10:00:00.000Z");
      const expire = (await s.creditLedger.listAll()).find((r) => r.kind === "expire");
      expect([expire?.delta, expire?.ref, expire?.periodId]).toEqual([-37, `expire:${before?.periodId}`, before?.periodId]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("a trial not yet due is untouched, and so is a paid plan past its period", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s } = await seedCredits(db, "t2@example.com", { allowance: 37 });
      expect(await db.transaction((tx) => endTrialIfDue(scoped(tx, s.userId), new Date("2026-11-20T00:00:00Z")))).toBe(false);
      expect((await s.creditAccount.get())?.allowance).toBe(37);
      const paid = await seedCredits(db, "t2b@example.com", { allowance: 50, plan: "standard" });
      expect(await db.transaction((tx) => rollPeriodIfDue(scoped(tx, paid.s.userId), new Date("2027-03-01T00:00:00Z")))).toBe(false);
      expect((await paid.s.creditAccount.get())?.allowance).toBe(50);
    } finally {
      await close();
    }
  });

  it("a free account past its period gets a new period and no ledger rows", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s } = await seedCredits(db, "t3@example.com", { plan: "free", bonus: 4 });
      const before = await s.creditAccount.get();
      const rows = (await s.creditLedger.listAll()).length;
      expect(await db.transaction((tx) => rollPeriodIfDue(scoped(tx, s.userId), new Date("2026-12-20T00:00:00Z")))).toBe(true);
      const after = await s.creditAccount.get();
      expect(after?.periodId).not.toBe(before?.periodId);
      expect(after?.bonus).toBe(4);
      expect((await s.creditLedger.listAll()).length).toBe(rows);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("reserve rolls first: a lapsed trial with 37 allowance is refused after the roll", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "t4@example.com", { allowance: 37 });
      const r = await meter.reserve(db, { userId, task: "score_fit", now: afterTrial });
      expect(r).toMatchObject({ ok: false, code: "no_credits" });
      expect((await s.subscription.get())?.plan).toBe("free");
      expect((await s.creditAccount.get())?.allowance).toBe(0);
      await assertLedgerMatchesBalance(db);
      // Still inside the trial, the same account can spend.
      const other = await seedCredits(db, "t4b@example.com", { allowance: 37 });
      expect((await meter.reserve(db, { userId: other.userId, task: "score_fit", now: T0 })).ok).toBe(true);
    } finally {
      await close();
    }
  });
});
