import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { features } from "@/lib/hosted/features";

const base = {
  DATABASE_URL: "postgres://postgres:postgres@localhost:5432/jobsmith",
  BETTER_AUTH_SECRET: "x".repeat(32),
  APP_URL: "http://localhost:3000",
  NODE_ENV: "test",
};

describe("features", () => {
  it("is all off for a self-hosted copy, reset only with an email driver", () => {
    const off = features(parseEnv(base));
    expect(Object.values({ ...off, passwordReset: false }).every((v) => v === false)).toBe(true);
    expect(off.passwordReset).toBe(false);
    expect(features(parseEnv({ ...base, EMAIL_PROVIDER: "fake", EMAIL_FROM: "owner@northwind.example" })).passwordReset).toBe(true);
  });

  it("turns the hosted set on with HOSTED", () => {
    const on = features(parseEnv({ ...base, HOSTED: "true" }));
    expect(on).toMatchObject({
      hosted: true,
      publicSignup: true,
      emailVerification: true,
      passwordReset: true,
      credits: true,
      legal: true,
      admin: true,
      storageQuota: true,
      billing: false,
    });
  });

  it("turns billing on only with a billing provider", () => {
    expect(features(parseEnv({ ...base, HOSTED: "true", BILLING_PROVIDER: "fake" })).billing).toBe(true);
    expect(features(parseEnv({ ...base, BILLING_PROVIDER: "fake" })).billing).toBe(false);
  });
});
