import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { consumeDeleteToken, issueDeleteToken } from "@/lib/account/confirm";
import { confirmDelete, startDelete, WRONG_PASSWORD_MESSAGE } from "@/lib/account/delete-flow";
import type { DeletionDeps } from "@/lib/account/ports";
import * as schema from "@/lib/db/schema";
import { createFakeEmailDriver } from "@/lib/email/fake";
import { createMemoryStorage } from "@/lib/storage/memory";
import { createTestUser, makeTestDb } from "../helpers/db";
import { seedAccount } from "../helpers/account";
import { latestLink, readOutbox } from "../helpers/outbox";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "confirm-outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const minutes = (base: Date, n: number) => new Date(base.getTime() + n * 60_000);
const t0 = new Date("2026-12-01T10:00:00Z");

describe("delete tokens", () => {
  it("is valid for 59 minutes, invalid at 61, and works once", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "riley@example.com");
      const issued = await issueDeleteToken(db, user.id, t0);
      if (!issued.ok) throw new Error("not issued");
      const { token } = issued.data;
      expect(await consumeDeleteToken(db, user.id, token, minutes(t0, 59))).toBe(true);
      expect(await consumeDeleteToken(db, user.id, token, minutes(t0, 59))).toBe(false);

      const late = await issueDeleteToken(db, user.id, t0);
      if (!late.ok) throw new Error("not issued");
      expect(await consumeDeleteToken(db, user.id, late.data.token, minutes(t0, 61))).toBe(false);
    } finally {
      await close();
    }
  });

  it("refuses a token for another user and stores only a hash", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await createTestUser(db, "a@example.com");
      const b = await createTestUser(db, "b@example.com");
      const issued = await issueDeleteToken(db, a.id, t0);
      if (!issued.ok) throw new Error("not issued");
      const rows = await db.select().from(schema.verification);
      expect(rows.some((row) => row.identifier.includes(issued.data.token))).toBe(false);
      expect(await consumeDeleteToken(db, b.id, issued.data.token, t0)).toBe(false);
      expect(await consumeDeleteToken(db, a.id, issued.data.token, t0)).toBe(true);
    } finally {
      await close();
    }
  });

  it("limits issuing to 3 a day", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "riley@example.com");
      for (let n = 0; n < 3; n += 1) expect((await issueDeleteToken(db, user.id, t0)).ok).toBe(true);
      expect(await issueDeleteToken(db, user.id, t0)).toMatchObject({ ok: false, code: "rate_limited" });
      expect((await issueDeleteToken(db, user.id, new Date(t0.getTime() + 86_400_001))).ok).toBe(true);
    } finally {
      await close();
    }
  });
});

function startDeps(driver: ReturnType<typeof createFakeEmailDriver> | null, valid: string) {
  return {
    verifyPassword: async (password: string) => password === valid,
    email: driver,
    link: (token: string) => `https://jobs.northwind.example/settings?delete=${token}`,
    now: () => t0,
  };
}

describe("startDelete", () => {
  it("answers a wrong password with its own message and sends nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "riley@example.com");
      const result = await startDelete(
        db,
        { userId: user.id, email: user.email, password: "wrong" },
        startDeps(createFakeEmailDriver({ dir }), "right password here"),
      );
      expect(result).toMatchObject({ ok: false, code: "wrong_password", message: WRONG_PASSWORD_MESSAGE });
      expect(WRONG_PASSWORD_MESSAGE).toBe("That password is not right.");
      expect(readOutbox(dir)).toEqual([]);
      expect(await db.select().from(schema.verification)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("mails a delete_confirm link when there is an email driver", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "riley@example.com");
      const result = await startDelete(
        db,
        { userId: user.id, email: user.email, password: "right password here" },
        startDeps(createFakeEmailDriver({ dir }), "right password here"),
      );
      expect(result).toEqual({ ok: true, data: { needsTyping: false } });
      expect(latestLink(dir, "riley@example.com", "delete_confirm")).toContain("/settings?delete=");
    } finally {
      await close();
    }
  });

  it("asks for the typed phrase when there is no email driver", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "riley@example.com");
      const result = await startDelete(
        db,
        { userId: user.id, email: user.email, password: "right password here" },
        startDeps(null, "right password here"),
      );
      expect(result).toEqual({ ok: true, data: { needsTyping: true } });
    } finally {
      await close();
    }
  });
});

describe("confirmDelete", () => {
  async function setup(withEmail: boolean) {
    const { db, close } = await makeTestDb();
    const seeded = await seedAccount(db, "riley@example.com");
    await createTestUser(db, "second@example.com");
    const scheduled: (() => Promise<void>)[] = [];
    const deletion: DeletionDeps = {
      storage: seeded.storage,
      billing: null,
      email: withEmail ? createFakeEmailDriver({ dir }) : null,
      now: () => t0,
      hosted: false,
    };
    return { db, close, seeded, scheduled, deps: { deletion, schedule: (task: () => Promise<void>) => scheduled.push(task) } };
  }

  it("with email, only a valid token confirms; the typed phrase does not skip the mail", async () => {
    const { db, close, seeded, scheduled, deps } = await setup(true);
    try {
      const input = { userId: seeded.user.id, address: "riley@example.com" };
      expect(await confirmDelete(db, { ...input, typed: "delete my account" }, deps)).toMatchObject({ ok: false, code: "invalid" });
      expect(await confirmDelete(db, { ...input, token: "made-up" }, deps)).toMatchObject({ ok: false, code: "invalid" });
      expect(scheduled).toHaveLength(0);
      const issued = await issueDeleteToken(db, seeded.user.id, t0);
      if (!issued.ok) throw new Error("not issued");
      const result = await confirmDelete(db, { ...input, token: issued.data.token }, deps);
      expect(result.ok).toBe(true);
      expect(scheduled).toHaveLength(1);
      await scheduled[0]();
      const [job] = await db.select().from(schema.deletionJob);
      expect(job.status).toBe("verified");
      expect(await db.select().from(schema.user).where(eq(schema.user.id, seeded.user.id))).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("without email, exactly the phrase confirms", async () => {
    const { db, close, seeded, scheduled, deps } = await setup(false);
    try {
      const input = { userId: seeded.user.id, address: "riley@example.com" };
      expect(await confirmDelete(db, { ...input, typed: "Delete my account" }, deps)).toMatchObject({ ok: false, code: "invalid" });
      expect(await confirmDelete(db, { ...input, typed: "delete my account" }, deps)).toMatchObject({ ok: true });
      expect(scheduled).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("passes on last_account for the only account of a self-hosted copy", async () => {
    const { db, close } = await makeTestDb();
    try {
      const only = await createTestUser(db, "only@example.com");
      const deps = {
        deletion: { storage: createMemoryStorage(), billing: null, email: null, now: () => t0, hosted: false },
        schedule: () => {},
      };
      expect(await confirmDelete(db, { userId: only.id, address: only.email, typed: "delete my account" }, deps)).toMatchObject({
        ok: false,
        code: "last_account",
      });
    } finally {
      await close();
    }
  });
});
