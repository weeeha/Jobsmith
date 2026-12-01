import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { signUpWithEmail, type SignUpDeps, type SignUpInput } from "@/lib/auth/signup-action";
import { resendVerification } from "@/lib/auth/resend-verification";
import { createFakeEmailDriver } from "@/lib/email/fake";
import type { EmailDriver } from "@/lib/email/driver";
import { fail } from "@/lib/result";
import { readOutbox } from "../helpers/outbox";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "signup-outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const input: SignUpInput = {
  name: "Riley Example",
  email: "riley@example.com",
  password: "correct horse battery",
  invite: undefined,
  acceptTerms: true,
};

function depsWith(overrides: Partial<SignUpDeps> = {}): SignUpDeps {
  const driver = createFakeEmailDriver({ dir });
  return {
    // A new sign-up sends verify_email, as the auth hook does.
    signUp: vi.fn(async (body) => {
      await driver.send({
        to: body.email,
        template: "verify_email",
        data: { name: body.name, url: "https://jobs.northwind.example/api/auth/verify-email?token=t" },
      });
    }),
    email: driver,
    links: { signInUrl: "https://jobs.northwind.example/login", resetUrl: "https://jobs.northwind.example/reset-password" },
    clientAddress: "203.0.113.7",
    now: () => new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

describe("signUpWithEmail", () => {
  it("answers a new and a known address with the same body", async () => {
    const { db, close } = await makeTestDb();
    try {
      const existing = await createTestUser(db, "known@example.com");
      await scoped(db, existing.id).profile.setEmailKey("known@example.com");

      const fresh = await signUpWithEmail(db, input, depsWith());
      const known = await signUpWithEmail(db, { ...input, email: "Known+x@Example.com" }, depsWith());
      expect(known).toEqual(fresh);
      expect(fresh).toEqual({ ok: true, data: { answer: "check_email" } });
      expect(readOutbox(dir).map((m) => [m.to, m.template])).toEqual([
        ["riley@example.com", "verify_email"],
        ["Known+x@Example.com", "signup_existing"],
      ]);
    } finally {
      await close();
    }
  });

  it("fails email_failed when the driver cannot send, for a known address and for a new one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const broken: EmailDriver = { name: "fake", send: async () => fail("email_error", "down") };
      const existing = await createTestUser(db, "known@example.com");
      await scoped(db, existing.id).profile.setEmailKey("known@example.com");
      const known = await signUpWithEmail(db, { ...input, email: "known@example.com" }, depsWith({ email: broken }));
      expect(known).toMatchObject({ ok: false, code: "email_failed", message: "We could not send the email. Try again in a minute." });

      const failing = depsWith({
        signUp: vi.fn(async () => {
          throw new Error("email_send_failed");
        }),
      });
      expect(await signUpWithEmail(db, input, failing)).toMatchObject({ ok: false, code: "email_failed" });
    } finally {
      await close();
    }
  });

  it("passes the invite code on and turns a refused sign-up into invalid", async () => {
    const { db, close } = await makeTestDb();
    try {
      const signUp = vi.fn(async () => {
        throw Object.assign(new Error("refused"), { statusCode: 403, body: { message: "That invite code is not right." } });
      });
      const result = await signUpWithEmail(db, { ...input, invite: " code " }, depsWith({ signUp }));
      expect(result).toMatchObject({ ok: false, code: "invalid", message: "That invite code is not right." });
      expect(signUp).toHaveBeenCalledWith(expect.objectContaining({ email: "riley@example.com" }), "code");
    } finally {
      await close();
    }
  });

  it("limits sign-ups to 3 an hour from one address and 20 with none", async () => {
    const { db, close } = await makeTestDb();
    try {
      const d = depsWith();
      for (const n of [1, 2, 3]) {
        expect((await signUpWithEmail(db, { ...input, email: `r${n}@example.com` }, d)).ok).toBe(true);
      }
      expect(await signUpWithEmail(db, { ...input, email: "r4@example.com" }, d)).toMatchObject({ ok: false, code: "rate_limited" });
      const shared = depsWith({ clientAddress: null });
      for (let n = 0; n < 20; n += 1) {
        expect((await signUpWithEmail(db, { ...input, email: `s${n}@example.com` }, shared)).ok).toBe(true);
      }
      expect(await signUpWithEmail(db, { ...input, email: "s20@example.com" }, shared)).toMatchObject({ code: "rate_limited" });
    } finally {
      await close();
    }
  });
});

describe("resendVerification", () => {
  it("allows one a minute and five a day, per account", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "wait@example.com");
      const send = vi.fn(async () => {});
      let now = new Date("2026-12-01T10:00:00Z");
      const deps = { sendVerification: send, now: () => now };
      const call = () => resendVerification(db, { email: "wait@example.com" }, deps);

      expect((await call()).ok).toBe(true);
      expect(await call()).toMatchObject({ ok: false, code: "rate_limited" });
      for (let n = 0; n < 4; n += 1) {
        now = new Date(now.getTime() + 61_000);
        expect((await call()).ok).toBe(true);
      }
      now = new Date(now.getTime() + 61_000);
      expect(await call()).toMatchObject({ ok: false, code: "rate_limited" });
      expect(send).toHaveBeenCalledTimes(5);
      expect(user.id).toBeTruthy();
    } finally {
      await close();
    }
  });

  it("answers an unknown address the same way and limits it too", async () => {
    const { db, close } = await makeTestDb();
    try {
      const send = vi.fn(async () => {});
      const deps = { sendVerification: send, now: () => new Date("2026-12-01T10:00:00Z") };
      const first = await resendVerification(db, { email: "ghost@example.com" }, deps);
      expect(first).toEqual({ ok: true, data: { answer: "check_email" } });
      expect(await resendVerification(db, { email: "ghost@example.com" }, deps)).toMatchObject({ code: "rate_limited" });
    } finally {
      await close();
    }
  });
});
