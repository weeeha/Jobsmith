import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance } from "../helpers/ledger";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const PERIOD = crypto.randomUUID();
const start = new Date("2026-11-01T00:00:00Z");
const end = new Date("2026-11-15T00:00:00Z");

function account(over: Partial<typeof schema.creditAccount.$inferInsert> = {}) {
  return { allowance: 0, bonus: 0, periodAllowance: 0, periodId: PERIOD, periodStart: start, periodEnd: end, ...over };
}

function row(over: Record<string, unknown>) {
  return { kind: "debit", bucket: "allowance", delta: -1, periodId: PERIOD, balanceAfter: 0, actor: "system", ...over } as never;
}

describe("credit scoped helpers", () => {
  it("lockForUpdate returns the caller's row only and null when there is none", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "ca@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "cb@example.com")).id);
      await a.creditAccount.insert(account({ allowance: 7 }));
      await db.transaction(async (tx) => {
        const locked = await scoped(tx, a.userId).creditAccount.lockForUpdate();
        expect(locked?.allowance).toBe(7);
        expect(await scoped(tx, b.userId).creditAccount.lockForUpdate()).toBeNull();
      });
    } finally {
      await close();
    }
  });

  it("insert ignores a smuggled user id", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "cc@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "cd@example.com")).id);
      const created = await a.creditAccount.insert({ ...account(), userId: b.userId } as never);
      expect(created.userId).toBe(a.userId);
      const sub = await a.subscription.insert({ provider: "fake", plan: "trial", status: "trialing", userId: b.userId } as never);
      expect(sub.userId).toBe(a.userId);
      const [led] = await a.creditLedger.insertMany([row({ userId: b.userId, kind: "grant", delta: 3, balanceAfter: 3 })]);
      expect(led.userId).toBe(a.userId);
      expect(await b.creditAccount.get()).toBeNull();
      expect(await b.subscription.get()).toBeNull();
      expect(await b.creditLedger.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("netToday counts a reservation of two debit rows once and ignores a fully refunded one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "ce@example.com")).id);
      await a.creditAccount.insert(account());
      const dayStart = new Date("2026-11-10T00:00:00Z");
      const at = new Date("2026-11-10T09:00:00Z");
      const r1 = crypto.randomUUID();
      const r2 = crypto.randomUUID();
      const r3 = crypto.randomUUID();
      const old = crypto.randomUUID();
      await a.creditLedger.insertMany([
        // r1: one reservation split over two buckets, six credits in all
        row({ task: "tailored_cv", reservationId: r1, delta: -4, createdAt: at, units: 1 }),
        row({ task: "tailored_cv", reservationId: r1, bucket: "bonus", delta: -2, createdAt: at }),
        // r2: debit then full refund
        row({ task: "fit_brief", reservationId: r2, delta: -6, createdAt: at }),
        row({ task: "fit_brief", reservationId: r2, kind: "refund", delta: 6, createdAt: at }),
        // r3: half refunded
        row({ task: "fit_brief", reservationId: r3, delta: -6, createdAt: at }),
        row({ task: "fit_brief", reservationId: r3, kind: "refund", delta: 3, createdAt: at }),
        // before the day
        row({ task: "fit_brief", reservationId: old, delta: -9, createdAt: new Date("2026-11-09T23:59:59Z") }),
      ]);
      expect(await a.creditLedger.netToday(null, dayStart)).toEqual({ reservations: 2, credits: 9 });
      expect(await a.creditLedger.netToday("tailored_cv", dayStart)).toEqual({ reservations: 1, credits: 6 });
      expect(await a.creditLedger.netToday("fit_brief", dayStart)).toEqual({ reservations: 1, credits: 3 });
      expect(await a.creditLedger.netToday("question_bank", dayStart)).toEqual({ reservations: 0, credits: 0 });
    } finally {
      await close();
    }
  });

  it("sumDeltas matches a hand-built set and ordering follows write order", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "cf@example.com")).id);
      const t = new Date("2026-11-10T09:00:00Z");
      await a.creditAccount.insert(account({ allowance: 7, bonus: 5 }));
      await a.creditLedger.insertMany([
        row({ kind: "grant", delta: 10, balanceAfter: 10, createdAt: t }),
        row({ kind: "comp", bucket: "bonus", delta: 5, balanceAfter: 15, createdAt: t }),
        row({ delta: -3, balanceAfter: 12, createdAt: t, reservationId: crypto.randomUUID() }),
      ]);
      expect(await a.creditLedger.sumDeltas()).toEqual({ allowance: 7, bonus: 5 });
      expect((await a.creditLedger.listAll()).map((r) => r.delta)).toEqual([10, 5, -3]);
      expect((await a.creditLedger.listRecent(2)).map((r) => r.delta)).toEqual([-3, 5]);
      expect(await a.creditLedger.listUsage(new Date("2026-11-11T00:00:00Z"))).toEqual([]);
      expect(await a.creditLedger.hasRef("x")).toBe(false);
    } finally {
      await close();
    }
  });
});

describe("assertLedgerMatchesBalance", () => {
  it("passes for a consistent set and names the user when one row is removed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "cg@example.com");
      const a = scoped(db, user.id);
      await a.creditAccount.insert(account({ allowance: 7 }));
      const [first] = await a.creditLedger.insertMany([
        row({ kind: "grant", delta: 10, balanceAfter: 10 }),
        row({ delta: -3, balanceAfter: 7, reservationId: crypto.randomUUID() }),
      ]);
      await assertLedgerMatchesBalance(db);
      await db.delete(schema.creditLedger).where(eq(schema.creditLedger.id, first.id));
      await expect(assertLedgerMatchesBalance(db)).rejects.toThrow(user.id);
    } finally {
      await close();
    }
  });
});
