import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { signUpWithEmail, type SignUpDeps, type SignUpInput } from "@/lib/auth/signup-action";

// These cases return before the first database read.
const noDb = {} as Db;

const input: SignUpInput = {
  name: "Riley Example",
  email: "riley@example.com",
  password: "correct horse battery",
  invite: undefined,
  acceptTerms: true,
};

const deps = (): SignUpDeps => ({
  signUp: vi.fn(),
  email: null,
  links: { signInUrl: "https://jobs.northwind.example/login", resetUrl: "https://jobs.northwind.example/reset-password" },
  clientAddress: "203.0.113.7",
  now: () => new Date("2026-12-01T10:00:00Z"),
});

describe("signUpWithEmail validation", () => {
  it("fails terms_required without the box", async () => {
    const d = deps();
    const result = await signUpWithEmail(noDb, { ...input, acceptTerms: false }, d);
    expect(result).toMatchObject({ ok: false, code: "terms_required" });
    expect(d.signUp).not.toHaveBeenCalled();
  });

  it("fails invalid with the field message for a short password", async () => {
    const result = await signUpWithEmail(noDb, { ...input, password: "elevenchars" }, deps());
    expect(result).toMatchObject({ ok: false, code: "invalid", message: "Use at least 12 characters." });
    expect(input.password.length).toBeGreaterThanOrEqual(12);
    expect("elevenchars".length).toBe(11);
  });

  it("fails invalid for a missing name or address", async () => {
    expect(await signUpWithEmail(noDb, { ...input, name: "  " }, deps())).toMatchObject({ code: "invalid" });
    expect(await signUpWithEmail(noDb, { ...input, email: "nope" }, deps())).toMatchObject({ code: "invalid" });
  });
});
