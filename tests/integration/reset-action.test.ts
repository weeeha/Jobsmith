import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildAuth } from "@/lib/auth/build";
import { requestReset, resetPasswordWithToken, EXPIRED_LINK_MESSAGE } from "@/lib/auth/reset-action";
import { createFakeEmailDriver } from "@/lib/email/fake";
import * as schema from "@/lib/db/schema";
import { makeTestDb } from "../helpers/db";
import { latestLink, readOutbox } from "../helpers/outbox";

const APP_URL = "https://jobs.northwind.example";
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "reset-outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function setup() {
  const { db, close } = await makeTestDb();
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
  await auth.api.signUpEmail({ body: { email: "owner@northwind.example", password: "correct horse battery", name: "Owner" } });
  const deps = (at: Date) => ({
    requestPasswordReset: async (email: string) => {
      await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
    },
    clientAddress: "203.0.113.7",
    now: () => at,
  });
  return { db, auth, close, deps };
}

describe("reset flow", () => {
  it("answers a known and an unknown address alike and mails only the known one", async () => {
    const { db, close, deps } = await setup();
    try {
      const at = new Date("2026-12-01T10:00:00Z");
      const known = await requestReset(db, { email: "owner@northwind.example" }, deps(at));
      const unknown = await requestReset(db, { email: "nobody@northwind.example" }, deps(at));
      expect(unknown).toEqual(known);
      expect(known.answer).toBe("If an account exists, a link is on its way");
      expect(readOutbox(dir).map((m) => [m.to, m.template])).toEqual([["owner@northwind.example", "reset_password"]]);
    } finally {
      await close();
    }
  });

  it("stays silent on the fourth request for one address inside an hour", async () => {
    const { db, close, deps } = await setup();
    try {
      const at = new Date("2026-12-01T10:00:00Z");
      const answers = [];
      for (let n = 0; n < 4; n += 1) {
        answers.push(await requestReset(db, { email: "owner@northwind.example" }, deps(at)));
      }
      expect(new Set(answers.map((a) => a.answer)).size).toBe(1);
      expect(readOutbox(dir)).toHaveLength(3);
    } finally {
      await close();
    }
  });

  it("changes the password with a valid token, ends every session, and refuses the token twice", async () => {
    const { db, auth, close, deps } = await setup();
    try {
      await auth.api.signInEmail({ body: { email: "owner@northwind.example", password: "correct horse battery" } });
      await requestReset(db, { email: "owner@northwind.example" }, deps(new Date("2026-12-01T10:00:00Z")));
      const token = new URL(latestLink(dir, "owner@northwind.example", "reset_password")).searchParams.get("token") ?? "";
      const reset = (password: string) =>
        resetPasswordWithToken(
          { token, password },
          { resetPassword: async (t, newPassword) => { await auth.api.resetPassword({ body: { token: t, newPassword } }); } },
        );
      expect((await reset("brand new passphrase")).ok).toBe(true);
      expect(await db.select().from(schema.session)).toHaveLength(0);
      await auth.api.signInEmail({ body: { email: "owner@northwind.example", password: "brand new passphrase" } });
      expect(await reset("yet another passphrase")).toMatchObject({ ok: false, message: EXPIRED_LINK_MESSAGE });
      const [row] = await db.select().from(schema.user).where(eq(schema.user.email, "owner@northwind.example"));
      expect(row.emailVerified).toBe(true);
    } finally {
      await close();
    }
  });
});
