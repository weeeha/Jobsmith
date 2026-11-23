import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ config: null as null | Record<string, unknown> }));
vi.mock("@/lib/env", () => ({ env: () => ({ BILLING_CONFIG: state.config, APP_URL: "https://jobs.northwind.example" }) }));

import { fakeCheckoutDeps } from "@/lib/billing/runtime";

describe("the development checkout gate", () => {
  beforeEach(() => {
    state.config = { provider: "fake", webhookSecret: `whsec_${"k".repeat(24)}`, dir: ".jobsmith/billing" };
  });
  afterEach(() => vi.unstubAllEnvs());

  it("exists on the fake driver where fake drivers are allowed", () => {
    vi.stubEnv("VERCEL_ENV", "");
    expect(fakeCheckoutDeps()).not.toBeNull();
  });

  it("is absent on a production deployment even with the fake driver configured", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(fakeCheckoutDeps()).toBeNull();
  });

  it("is absent on the real provider and with billing off", () => {
    vi.stubEnv("VERCEL_ENV", "");
    state.config = { provider: "stripe", secretKey: "k".repeat(24), webhookSecret: "k".repeat(24), priceStandard: "p1", pricePlus: "p2" };
    expect(fakeCheckoutDeps()).toBeNull();
    state.config = null;
    expect(fakeCheckoutDeps()).toBeNull();
  });
});
