import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance } from "../helpers/ledger";
import { scoped } from "@/lib/db/scoped";
import { startTrial } from "@/lib/billing/state";
import * as schema from "@/lib/db/schema";

describe("startTrial", () => {
  const now = new Date("2026-11-01T10:00:00Z");

  it("creates the subscription, the credit account and one grant row", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "trial@example.com");
      expect(await startTrial(db, user.id, now)).toBe(true);
      const s = scoped(db, user.id);
      const sub = await s.subscription.get();
      expect(sub).toMatchObject({ plan: "trial", status: "trialing", provider: "fake" });
      expect(sub?.trialEndsAt?.toISOString()).toBe("2026-11-15T10:00:00.000Z");
      const account = await s.creditAccount.get();
      expect(account).toMatchObject({ allowance: 100, bonus: 0, periodAllowance: 100 });
      expect(account?.periodStart).toEqual(now);
      expect(account?.periodEnd.toISOString()).toBe("2026-11-15T10:00:00.000Z");
      const ledger = await s.creditLedger.listAll();
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({
        kind: "grant",
        bucket: "allowance",
        delta: 100,
        ref: `trial:${user.id}`,
        actor: "system",
        balanceAfter: 100,
        periodId: account?.periodId,
      });
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("a second call returns false and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "trial2@example.com");
      expect(await startTrial(db, user.id, now)).toBe(true);
      expect(await startTrial(db, user.id, new Date("2026-11-02T10:00:00Z"))).toBe(false);
      expect(await db.select().from(schema.subscription)).toHaveLength(1);
      expect(await db.select().from(schema.creditAccount)).toHaveLength(1);
      expect(await db.select().from(schema.creditLedger)).toHaveLength(1);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("writes the billing provider's name when given one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "trial3@example.com");
      await startTrial(db, user.id, now, { provider: "stripe" });
      expect((await scoped(db, user.id).subscription.get())?.provider).toBe("stripe");
    } finally {
      await close();
    }
  });
});
