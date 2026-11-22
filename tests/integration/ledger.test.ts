import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance } from "../helpers/ledger";
import { scoped } from "@/lib/db/scoped";
import { debitCredits, ensureFreeAccount, expireAllowance, grantCredits, setPeriod } from "@/lib/credits/ledger";
import { startTrial } from "@/lib/billing/state";
import * as schema from "@/lib/db/schema";

const now = new Date("2026-11-10T10:00:00Z");

async function withAccount(email: string, allowance: number, bonus: number) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await ensureFreeAccount(s, now);
  if (allowance) await grantCredits(s, { bucket: "allowance", amount: allowance, kind: "grant", ref: null, actor: "system", now });
  if (bonus) await grantCredits(s, { bucket: "bonus", amount: bonus, kind: "comp", ref: null, actor: "admin", now });
  return { db, close, s, userId: user.id };
}

describe("debitCredits", () => {
  it("takes allowance first, then bonus, one row per bucket", async () => {
    const { db, close, s } = await withAccount("l1@example.com", 8, 5);
    try {
      const reservationId = crypto.randomUUID();
      const generationId = null;
      expect(await debitCredits(s, { task: "fit_brief", units: 7, generationId, reservationId, amount: 10, now })).toEqual({ rows: 2 });
      const account = await s.creditAccount.get();
      expect([account?.allowance, account?.bonus]).toEqual([0, 3]);
      const rows = await s.creditLedger.listByReservation(reservationId);
      expect(rows.map((r) => [r.bucket, r.delta, r.units])).toEqual([
        ["allowance", -8, 7],
        ["bonus", -2, null],
      ]);
      expect(new Set(rows.map((r) => r.periodId))).toEqual(new Set([account?.periodId]));
      expect((await s.creditLedger.listRecent(1))[0].balanceAfter).toBe(3);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("writes one row when the allowance covers it", async () => {
    const { db, close, s } = await withAccount("l2@example.com", 8, 0);
    try {
      expect(await debitCredits(s, { task: "cover_letter", generationId: null, reservationId: crypto.randomUUID(), amount: 3, now })).toEqual({ rows: 1 });
      expect((await s.creditAccount.get())?.allowance).toBe(5);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("throws when the balance cannot cover the amount and changes nothing", async () => {
    const { db, close, s } = await withAccount("l3@example.com", 2, 1);
    try {
      await expect(
        debitCredits(s, { task: "fit_brief", generationId: null, reservationId: crypto.randomUUID(), amount: 4, now }),
      ).rejects.toThrow(/exceeds/);
      expect((await s.creditAccount.get())?.allowance).toBe(2);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("grantCredits", () => {
  it("is idempotent on ref and writes kind comp for a comp", async () => {
    const { db, close, s } = await withAccount("l4@example.com", 0, 0);
    try {
      const input = { bucket: "allowance", amount: 600, kind: "grant", ref: "invoice:in_0001", actor: "billing", now } as const;
      expect(await grantCredits(s, input)).toBe(true);
      expect(await grantCredits(s, input)).toBe(false);
      expect((await s.creditAccount.get())?.allowance).toBe(600);
      await grantCredits(s, { bucket: "bonus", amount: 25, kind: "comp", ref: null, actor: "admin", now });
      const rows = await s.creditLedger.listAll();
      expect(rows.map((r) => [r.kind, r.bucket, r.delta, r.actor])).toEqual([
        ["grant", "allowance", 600, "billing"],
        ["comp", "bonus", 25, "admin"],
      ]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("expireAllowance", () => {
  it("expires what is left and leaves bonus alone", async () => {
    const { db, close, s } = await withAccount("l5@example.com", 40, 7);
    try {
      expect(await expireAllowance(s, { ref: "expire:p1", now })).toBe(40);
      const account = await s.creditAccount.get();
      expect([account?.allowance, account?.bonus]).toEqual([0, 7]);
      const newest = (await s.creditLedger.listRecent(1))[0];
      expect([newest.kind, newest.delta, newest.balanceAfter]).toEqual(["expire", -40, 7]);
      expect(await expireAllowance(s, { ref: "expire:p2", now })).toBe(0);
      expect(await s.creditLedger.listAll()).toHaveLength(3);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("setPeriod and ensureFreeAccount", () => {
  it("setPeriod starts a new period id and moves no credits", async () => {
    const { db, close, s } = await withAccount("l6@example.com", 5, 0);
    try {
      const before = await s.creditAccount.get();
      const start = new Date("2026-12-01T00:00:00Z");
      const end = new Date("2026-12-31T00:00:00Z");
      const id = await setPeriod(s, { start, end, allowance: 600 });
      const after = await s.creditAccount.get();
      expect(after?.periodId).toBe(id);
      expect(id).not.toBe(before?.periodId);
      expect([after?.periodStart, after?.periodEnd, after?.periodAllowance, after?.allowance]).toEqual([start, end, 600, 5]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("ensureFreeAccount twice creates one subscription and one account and no ledger rows", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "l7@example.com")).id);
      await ensureFreeAccount(s, now);
      const again = await ensureFreeAccount(s, new Date(now.getTime() + 1000));
      expect(again.periodStart).toEqual(now);
      expect(await db.select().from(schema.subscription)).toHaveLength(1);
      expect(await db.select().from(schema.creditAccount)).toHaveLength(1);
      expect(await db.select().from(schema.creditLedger)).toHaveLength(0);
      expect((await s.subscription.get())?.plan).toBe("free");
      expect(again.periodEnd.toISOString()).toBe("2026-12-10T10:00:00.000Z");
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("keeps a trial's subscription when only the account is missing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "l8@example.com");
      await startTrial(db, user.id, now);
      await ensureFreeAccount(scoped(db, user.id), now);
      expect((await scoped(db, user.id).subscription.get())?.plan).toBe("trial");
    } finally {
      await close();
    }
  });
});
