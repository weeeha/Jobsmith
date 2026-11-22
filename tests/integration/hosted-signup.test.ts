import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { checkHostedSignUp } from "@/lib/auth/hosted-signup";
import { expectOk } from "../helpers/result";
import type { Result } from "@/lib/result";

const codeOf = (result: Result<unknown, string>): string => (result.ok ? "ok" : result.code);

const list = new Set(["mailinator.com"]);
const invite = "i".repeat(16);

describe("checkHostedSignUp", () => {
  it("asks for the invite code when one is configured", async () => {
    const { db, close } = await makeTestDb();
    try {
      const base = { email: "riley@northwind.example", inviteConfigured: invite, list };
      expect(codeOf(await checkHostedSignUp(db, { ...base, inviteProvided: undefined }))).toBe("invite_required");
      expect(codeOf(await checkHostedSignUp(db, { ...base, inviteProvided: "n".repeat(16) }))).toBe("invite_wrong");
      expectOk(await checkHostedSignUp(db, { ...base, inviteProvided: invite }));
    } finally {
      await close();
    }
  });

  it("refuses a disposable domain, and checks the invite first", async () => {
    const { db, close } = await makeTestDb();
    try {
      const base = { email: "x@mailinator.com", list };
      expect(codeOf(await checkHostedSignUp(db, { ...base, inviteConfigured: null, inviteProvided: undefined }))).toBe(
        "disposable_domain",
      );
      expect(
        codeOf(await checkHostedSignUp(db, { ...base, inviteConfigured: invite, inviteProvided: "n".repeat(16) })),
      ).toBe("invite_wrong");
    } finally {
      await close();
    }
  });

  it("refuses an address whose normalized form already has an account", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "a.b@gmail.com");
      await scoped(db, user.id).profile.setEmailKey("ab@gmail.com");
      const input = { inviteConfigured: null, inviteProvided: undefined, list };
      expect(codeOf(await checkHostedSignUp(db, { ...input, email: "a.b+z@gmail.com" }))).toBe("address_taken");
      expect(expectOk(await checkHostedSignUp(db, { ...input, email: "Other.Person+tag@Northwind.example" })).emailKey).toBe(
        "other.person@northwind.example",
      );
    } finally {
      await close();
    }
  });
});
