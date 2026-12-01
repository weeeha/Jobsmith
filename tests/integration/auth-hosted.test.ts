import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildAuth, type AuthDeps } from "@/lib/auth/build";
import { createFakeEmailDriver } from "@/lib/email/fake";
import * as schema from "@/lib/db/schema";
import { makeTestDb } from "../helpers/db";
import { readOutbox } from "../helpers/outbox";

const APP_URL = "https://jobs.northwind.example";
const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "another long passphrase";
const list = new Set(["mailinator.com"]);

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "auth-outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function setup(overrides: Partial<AuthDeps> = {}) {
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
    disposable: list,
    rateLimitEnabled: false,
    nextCookies: false,
    ...overrides,
  });
  return { db, auth, close };
}

function tokenFrom(link: string): string {
  return new URL(link).searchParams.get("token") ?? "";
}

async function signUp(auth: Awaited<ReturnType<typeof setup>>["auth"], email: string, name = "Riley") {
  return auth.api.signUpEmail({ body: { email, password: PASSWORD, name } });
}

describe("hosted auth", () => {
  it("makes the first account verified, with a profile key and no email", async () => {
    const { db, auth, close } = await setup();
    try {
      const result = await signUp(auth, "Owner.One@Northwind.example", "Owner");
      expect(result.user.emailVerified).toBe(true);
      expect(readOutbox(dir)).toEqual([]);
      const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.userId, result.user.id));
      expect(profile.emailKey).toBe("owner.one@northwind.example");
      // A verified account signs straight in.
      const session = await auth.api.signInEmail({ body: { email: "owner.one@northwind.example", password: PASSWORD } });
      expect(session.user.id).toBe(result.user.id);
    } finally {
      await close();
    }
  });

  it("creates an unverified user, mails a link, refuses sign-in, then verifies from the link", async () => {
    const { db, auth, close } = await setup();
    try {
      await signUp(auth, "owner@northwind.example", "Owner");
      const created = await signUp(auth, "riley@example.com");
      expect(created.token).toBeNull();
      const [user] = await db.select().from(schema.user).where(eq(schema.user.email, "riley@example.com"));
      expect(user.emailVerified).toBe(false);
      const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.userId, user.id));
      expect(profile.emailKey).toBe("riley@example.com");

      const mail = readOutbox(dir).filter((m) => m.to === "riley@example.com");
      expect(mail.map((m) => m.template)).toEqual(["verify_email"]);
      expect(new URL(mail[0].links[0]).origin).toBe(new URL(APP_URL).origin);

      await expect(
        auth.api.signInEmail({ body: { email: "riley@example.com", password: PASSWORD } }),
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(await db.select().from(schema.session).where(eq(schema.session.userId, user.id))).toHaveLength(0);

      await auth.api.verifyEmail({ query: { token: tokenFrom(mail[0].links[0]) } });
      const [after] = await db.select().from(schema.user).where(eq(schema.user.id, user.id));
      expect(after.emailVerified).toBe(true);
      const signedIn = await auth.api.signInEmail({ body: { email: "riley@example.com", password: PASSWORD } });
      expect(signedIn.user.id).toBe(user.id);
    } finally {
      await close();
    }
  });

  it("resets the password from the mailed link and revokes every session", async () => {
    const { db, auth, close } = await setup();
    try {
      const owner = await signUp(auth, "owner@northwind.example", "Owner");
      await auth.api.signInEmail({ body: { email: "owner@northwind.example", password: PASSWORD } });
      await auth.api.signInEmail({ body: { email: "owner@northwind.example", password: PASSWORD } });
      const before = await db.select().from(schema.session).where(eq(schema.session.userId, owner.user.id));
      expect(before.length).toBe(2);

      await auth.api.requestPasswordReset({ body: { email: "owner@northwind.example", redirectTo: "/reset-password" } });
      const mail = readOutbox(dir).filter((m) => m.template === "reset_password");
      expect(mail).toHaveLength(1);
      expect(mail[0].links[0].startsWith(`${APP_URL}/reset-password?token=`)).toBe(true);

      await auth.api.resetPassword({ body: { newPassword: NEW_PASSWORD, token: tokenFrom(mail[0].links[0]) } });
      expect(await db.select().from(schema.session).where(eq(schema.session.userId, owner.user.id))).toHaveLength(0);
      await expect(
        auth.api.signInEmail({ body: { email: "owner@northwind.example", password: PASSWORD } }),
      ).rejects.toMatchObject({ statusCode: 401 });
      await auth.api.signInEmail({ body: { email: "owner@northwind.example", password: NEW_PASSWORD } });

      // The token works once.
      await expect(
        auth.api.resetPassword({ body: { newPassword: PASSWORD, token: tokenFrom(mail[0].links[0]) } }),
      ).rejects.toMatchObject({ statusCode: 400 });
    } finally {
      await close();
    }
  });

  it("answers an unknown address like a known one and sends nothing for it", async () => {
    const { auth, close } = await setup();
    try {
      await signUp(auth, "owner@northwind.example", "Owner");
      const known = await auth.api.requestPasswordReset({ body: { email: "owner@northwind.example" } });
      const unknown = await auth.api.requestPasswordReset({ body: { email: "nobody@northwind.example" } });
      expect(unknown).toEqual(known);
      expect(readOutbox(dir).filter((m) => m.template === "reset_password")).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("applies the hosted rules in order and answers a taken address like a new one", async () => {
    const { auth, close } = await setup({ inviteCode: "i".repeat(16) });
    try {
      // The first account skips the invite code.
      await signUp(auth, "owner@northwind.example", "Owner");
      const withInvite = (invite: string | undefined) => ({ "x-invite-code": invite ?? "" });
      await expect(
        auth.api.signUpEmail({ body: { email: "a@example.com", password: PASSWORD, name: "A" } }),
      ).rejects.toMatchObject({ statusCode: 403 });
      await expect(
        auth.api.signUpEmail({
          body: { email: "x@mailinator.com", password: PASSWORD, name: "X" },
          headers: withInvite("n".repeat(16)),
        }),
      ).rejects.toThrow(/invite code/i);
      await expect(
        auth.api.signUpEmail({
          body: { email: "x@mailinator.com", password: PASSWORD, name: "X" },
          headers: withInvite("i".repeat(16)),
        }),
      ).rejects.toThrow(/disposable/i);

      const fresh = await auth.api.signUpEmail({
        body: { email: "a.b@gmail.com", password: PASSWORD, name: "Ab" },
        headers: withInvite("i".repeat(16)),
      });
      const again = await auth.api.signUpEmail({
        body: { email: "a.b+z@gmail.com", password: PASSWORD, name: "Ab" },
        headers: withInvite("i".repeat(16)),
      });
      expect(Object.keys(again).sort()).toEqual(Object.keys(fresh).sort());
      expect(again.token).toBeNull();
      const templates = readOutbox(dir).filter((m) => m.to.includes("gmail")).map((m) => m.template);
      expect(templates).toEqual(["verify_email", "signup_existing"]);
    } finally {
      await close();
    }
  });

  it("changes nothing for a copy with HOSTED off", async () => {
    const { db, auth, close } = await setup({ hosted: false, passwordReset: false, email: null });
    try {
      const first = await signUp(auth, "owner@northwind.example", "Owner");
      expect(first.user.emailVerified).toBe(false);
      const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.userId, first.user.id));
      expect(profile).toBeUndefined();
      await expect(signUp(auth, "second@northwind.example")).rejects.toMatchObject({ statusCode: 403 });
    } finally {
      await close();
    }
  });
});
