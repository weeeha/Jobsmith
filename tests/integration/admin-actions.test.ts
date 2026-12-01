import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { compCredits, suspendAccount, unsuspendAccount } from "@/lib/admin/actions";
import { isAdminUser } from "@/lib/admin/guard";
import { dbMeter } from "@/lib/credits/meter";
import * as schema from "@/lib/db/schema";

const ADMIN_EMAILS = ["owner@northwind.example"];
const owner = { id: "owner-id", email: "Owner@Northwind.example", emailVerified: true };
const meter = dbMeter({ globalCap: () => 100_000 });

async function setup() {
  const { db, close } = await makeTestDb();
  const admin = await createTestUser(db, "owner@northwind.example");
  const actor = { ...owner, id: admin.id };
  const target = await seedCredits(db, "stranger@example.com", { allowance: 10 });
  const guard = { actor, adminEmails: ADMIN_EMAILS, now: T0 };
  return { db, close, guard, target, admin };
}

describe("isAdminUser", () => {
  it("needs a verified address on the list, in any case", () => {
    expect(isAdminUser(owner, ADMIN_EMAILS)).toBe(true);
    expect(isAdminUser({ ...owner, emailVerified: false }, ADMIN_EMAILS)).toBe(false);
    expect(isAdminUser({ ...owner, email: "other@example.com" }, ADMIN_EMAILS)).toBe(false);
    expect(isAdminUser(null, ADMIN_EMAILS)).toBe(false);
    expect(isAdminUser(owner, [])).toBe(false);
  });
});

describe("compCredits", () => {
  it("writes an admin_action, a comp row with ref admin:<id> and adds to bonus", async () => {
    const { db, close, guard, target } = await setup();
    try {
      const result = await compCredits(db, guard, { userId: target.userId, amount: 25, reason: "beta", note: "early tester" });
      expect(result).toMatchObject({ ok: true, data: { balance: 35 } });
      const [action] = await db.select().from(schema.adminAction);
      expect(action).toMatchObject({ action: "comp", amount: 25, reason: "beta", note: "early tester", targetUserId: target.userId });
      const comp = (await target.s.creditLedger.listAll()).find((r) => r.kind === "comp");
      expect(comp).toMatchObject({ bucket: "bonus", delta: 25, ref: `admin:${action.id}`, actor: "admin" });
      expect((await target.s.creditAccount.get())?.bonus).toBe(25);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("refuses 0, 1001, a 201 character note and a bad reason, writing nothing", async () => {
    const { db, close, guard, target } = await setup();
    try {
      for (const bad of [
        { amount: 0, reason: "support" },
        { amount: 1001, reason: "support" },
        { amount: 5, reason: "support", note: "n".repeat(201) },
        { amount: 5, reason: "bogus" },
        { amount: 1.5, reason: "support" },
      ]) {
        const result = await compCredits(db, guard, { userId: target.userId, ...bad });
        expect(result).toMatchObject({ ok: false, code: "invalid" });
      }
      expect(await db.select().from(schema.adminAction)).toHaveLength(0);
      expect((await target.s.creditAccount.get())?.bonus).toBe(0);
    } finally {
      await close();
    }
  });

  it("gives an account with no credit rows a free account first, and refuses an unknown account", async () => {
    const { db, close, guard } = await setup();
    try {
      const bare = await createTestUser(db, "bare@example.com");
      expect(await compCredits(db, guard, { userId: bare.id, amount: 3, reason: "support" })).toMatchObject({ ok: true, data: { balance: 3 } });
      expect(await compCredits(db, guard, { userId: "nobody", amount: 3, reason: "support" })).toMatchObject({ ok: false, code: "not_found" });
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("suspend and unsuspend", () => {
  it("suspends with a reason, makes reserve fail, and unsuspending restores it", async () => {
    const { db, close, guard, target } = await setup();
    try {
      expect(await suspendAccount(db, guard, { userId: target.userId, reason: "abuse" })).toMatchObject({ ok: true });
      const account = await target.s.creditAccount.get();
      expect(account?.suspendedAt).not.toBeNull();
      expect(account?.suspendedReason).toBe("abuse");
      expect(await meter.reserve(db, { userId: target.userId, task: "score_fit", now: T0 })).toMatchObject({ ok: false, code: "suspended" });
      expect(await unsuspendAccount(db, guard, { userId: target.userId })).toMatchObject({ ok: true });
      expect((await target.s.creditAccount.get())?.suspendedAt).toBeNull();
      expect((await meter.reserve(db, { userId: target.userId, task: "score_fit", now: T0 })).ok).toBe(true);
      const actions = await db.select({ action: schema.adminAction.action }).from(schema.adminAction);
      expect(actions.map((a) => a.action).sort()).toEqual(["suspend", "unsuspend"]);
    } finally {
      await close();
    }
  });

  it("refuses a reason outside the three suspension reasons", async () => {
    const { db, close, guard, target } = await setup();
    try {
      expect(await suspendAccount(db, guard, { userId: target.userId, reason: "support" })).toMatchObject({ ok: false, code: "invalid" });
    } finally {
      await close();
    }
  });
});

describe("every action checks the admin", () => {
  it("a non-admin and an unverified admin are refused and write nothing", async () => {
    const { db, close, guard, target } = await setup();
    try {
      const outsider = { ...guard, actor: { ...guard.actor, email: "outsider@example.com" } };
      const unverified = { ...guard, actor: { ...guard.actor, emailVerified: false } };
      for (const g of [outsider, unverified]) {
        expect(await compCredits(db, g, { userId: target.userId, amount: 5, reason: "support" })).toMatchObject({ ok: false, code: "not_admin" });
        expect(await suspendAccount(db, g, { userId: target.userId, reason: "abuse" })).toMatchObject({ ok: false, code: "not_admin" });
        expect(await unsuspendAccount(db, g, { userId: target.userId })).toMatchObject({ ok: false, code: "not_admin" });
      }
      expect(await db.select().from(schema.adminAction)).toHaveLength(0);
      expect((await target.s.creditAccount.get())?.suspendedAt).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("admin_action cascades", () => {
  it("deleting an admin nulls admin_user_id and deleting the target removes the rows", async () => {
    const { db, close, guard, target, admin } = await setup();
    try {
      await compCredits(db, guard, { userId: target.userId, amount: 5, reason: "support" });
      await db.delete(schema.user).where(eq(schema.user.id, admin.id));
      const [row] = await db.select().from(schema.adminAction);
      expect(row.adminUserId).toBeNull();
      await db.delete(schema.user).where(eq(schema.user.id, target.userId));
      expect(await db.select().from(schema.adminAction)).toHaveLength(0);
    } finally {
      await close();
    }
  });
});
