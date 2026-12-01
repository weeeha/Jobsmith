import { describe, expect, it } from "vitest";
import {
  fakeDriversAllowed,
  missingForHostedBoot,
  parseHostedConfig,
  type HostedConfig,
} from "@/lib/hosted/config";

const secret = "s".repeat(32);

const fullStrict = {
  NODE_ENV: "production",
  HOSTED: "true",
  EMAIL_PROVIDER: "resend",
  EMAIL_FROM: "hello@northwind.example",
  BILLING_PROVIDER: "stripe",
  STRIPE_SECRET_KEY: "k".repeat(24),
  STRIPE_WEBHOOK_SECRET: "w".repeat(24),
  STRIPE_PRICE_STANDARD: "price_a",
  STRIPE_PRICE_PLUS: "price_b",
  AI_PROVIDER: "gateway",
  STORAGE_PROVIDER: "s3",
  ADMIN_EMAILS: "owner@northwind.example",
  CRON_SECRET: secret,
  LEGAL_OPERATOR: "Northwind Traders Ltd",
  LEGAL_CONTACT_EMAIL: "privacy@northwind.example",
  LEGAL_HOSTING: "Vercel and Neon",
};

function configOf(source: Record<string, string | undefined>): HostedConfig {
  const result = parseHostedConfig(source);
  if (!result.ok || !result.config) throw new Error("expected a hosted config");
  return result.config;
}

describe("parseHostedConfig", () => {
  it("is off when HOSTED is unset or blank", () => {
    for (const value of [undefined, "", "  "]) {
      expect(parseHostedConfig({ HOSTED: value })).toEqual({ ok: true, config: null });
    }
  });

  it("is on only for exactly true", () => {
    const config = configOf({ HOSTED: "true" });
    expect(config.adminEmails).toEqual([]);
    expect(config.globalDailyCap).toBe(20000);
    for (const value of ["yes", "TRUE", "1"]) {
      expect(parseHostedConfig({ HOSTED: value })).toEqual({ ok: false, invalid: ["HOSTED"] });
    }
  });

  it("lower-cases and trims ADMIN_EMAILS", () => {
    const config = configOf({
      HOSTED: "true",
      ADMIN_EMAILS: " Owner@Northwind.example , second@northwind.example ",
    });
    expect(config.adminEmails).toEqual(["owner@northwind.example", "second@northwind.example"]);
  });

  it("reads the global cap and rejects bad values", () => {
    expect(configOf({ HOSTED: "true", CREDITS_GLOBAL_DAILY_CAP: "5000" }).globalDailyCap).toBe(5000);
    for (const value of ["0", "abc", "-4"]) {
      expect(parseHostedConfig({ HOSTED: "true", CREDITS_GLOBAL_DAILY_CAP: value })).toEqual({
        ok: false,
        invalid: ["CREDITS_GLOBAL_DAILY_CAP"],
      });
    }
  });

  it("refuses to boot hosted with the demo on", () => {
    expect(parseHostedConfig({ HOSTED: "true", DEMO_MODE: "true" })).toEqual({
      ok: false,
      invalid: ["DEMO_MODE"],
    });
  });

  it("ignores every other hosted variable when HOSTED is off", () => {
    expect(parseHostedConfig({ CREDITS_GLOBAL_DAILY_CAP: "abc", DEMO_MODE: "true" })).toEqual({
      ok: true,
      config: null,
    });
  });
});

describe("fakeDriversAllowed", () => {
  it("allows outside production and with the test flag in a production build", () => {
    expect(fakeDriversAllowed({ NODE_ENV: "test" })).toBe(true);
    expect(fakeDriversAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(fakeDriversAllowed({ NODE_ENV: "production", JOBSMITH_ALLOW_FAKE_DRIVERS: "true" })).toBe(true);
  });

  it("never allows them on a Vercel production deployment", () => {
    expect(
      fakeDriversAllowed({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        JOBSMITH_ALLOW_FAKE_DRIVERS: "true",
      }),
    ).toBe(false);
  });
});

describe("missingForHostedBoot", () => {
  const strictEmpty = { NODE_ENV: "production", HOSTED: "true" };

  it("names every missing variable in the contract order", () => {
    expect(missingForHostedBoot(strictEmpty, configOf(strictEmpty))).toEqual([
      "EMAIL_PROVIDER",
      "EMAIL_FROM",
      "BILLING_PROVIDER",
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_PRICE_STANDARD",
      "STRIPE_PRICE_PLUS",
      "AI_PROVIDER",
      "STORAGE_PROVIDER",
      "ADMIN_EMAILS",
      "CRON_SECRET",
      "LEGAL_OPERATOR",
      "LEGAL_CONTACT_EMAIL",
      "LEGAL_HOSTING",
    ]);
  });

  it("reports nothing for a full set", () => {
    expect(missingForHostedBoot(fullStrict, configOf(fullStrict))).toEqual([]);
  });

  it("checks the cron secret length at 32", () => {
    const short = { ...fullStrict, CRON_SECRET: "s".repeat(31) };
    expect(missingForHostedBoot(short, configOf(short))).toEqual(["CRON_SECRET"]);
    expect(missingForHostedBoot(fullStrict, configOf(fullStrict))).toEqual([]);
  });

  it.each([
    ["EMAIL_PROVIDER", "fake"],
    ["BILLING_PROVIDER", "fake"],
    ["AI_PROVIDER", "fake"],
    ["STORAGE_PROVIDER", "local"],
  ])("reports %s set to %s", (name, value) => {
    const source = { ...fullStrict, [name]: value };
    expect(missingForHostedBoot(source, configOf(source))).toEqual([name]);
  });

  it("reports nothing outside a strict build", () => {
    for (const nodeEnv of ["test", "development"]) {
      const source = { NODE_ENV: nodeEnv, HOSTED: "true" };
      expect(missingForHostedBoot(source, configOf(source))).toEqual([]);
    }
  });
});
