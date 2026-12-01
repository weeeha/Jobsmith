import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { afterVerified } from "@/lib/auth/after-verify";
import { buildAuth } from "@/lib/auth/build";
import { createFakeEmailDriver } from "@/lib/email/fake";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance } from "../helpers/ledger";
import { readOutbox } from "../helpers/outbox";

const now = new Date("2026-11-10T10:00:00Z");

describe("afterVerified", () => {
  it("with credits on creates the trial rows, once however often it runs", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "av1@example.com");
      await afterVerified(db, user.id, now, { credits: true });
      await afterVerified(db, user.id, now, { credits: true });
      const s = scoped(db, user.id);
      expect(await s.subscription.get()).toMatchObject({ plan: "trial", status: "trialing" });
      expect((await s.creditAccount.get())?.allowance).toBe(100);
      const ledger = await s.creditLedger.listAll();
      expect(ledger).toHaveLength(1);
      expect(ledger[0].ref).toBe(`trial:${user.id}`);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("with credits off writes nothing in any credit table", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "av2@example.com");
      await afterVerified(db, user.id, now, { credits: false });
      expect(await db.select().from(schema.subscription)).toHaveLength(0);
      expect(await db.select().from(schema.creditAccount)).toHaveLength(0);
      expect(await db.select().from(schema.creditLedger)).toHaveLength(0);
    } finally {
      await close();
    }
  });
});

describe("the real hosted auth flow", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "auth-credits-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("gives the first account its trial at creation and a stranger theirs only at verification", async () => {
    const { db, close } = await makeTestDb();
    try {
      const APP_URL = "https://jobs.northwind.example";
      const auth = buildAuth({
        db,
        appUrl: APP_URL,
        trustedOrigins: [APP_URL],
        secret: "s".repeat(32),
        allowSignup: false,
        demoMode: false,
        setupToken: undefined,
        production: false,
        hosted: true,
        inviteCode: null,
        passwordReset: true,
        email: createFakeEmailDriver({ dir }),
        disposable: new Set(),
        rateLimitEnabled: false,
        nextCookies: false,
      });
      const owner = await auth.api.signUpEmail({ body: { email: "owner@northwind.example", password: "correct horse battery", name: "Owner" } });
      expect(await scoped(db, owner.user.id).creditAccount.get()).toMatchObject({ allowance: 100 });

      await auth.api.signUpEmail({ body: { email: "riley@example.com", password: "correct horse battery", name: "Riley" } });
      const [riley] = await db.select().from(schema.user).where(eq(schema.user.email, "riley@example.com"));
      expect(await scoped(db, riley.id).creditAccount.get()).toBeNull();
      const link = readOutbox(dir).find((m) => m.to === "riley@example.com")?.links[0] ?? "";
      const token = new URL(link).searchParams.get("token") ?? "";
      await auth.api.verifyEmail({ query: { token } });
      const s = scoped(db, riley.id);
      expect(await s.subscription.get()).toMatchObject({ plan: "trial" });
      expect((await s.creditAccount.get())?.allowance).toBe(100);
      expect(await s.creditLedger.listAll()).toHaveLength(1);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});
