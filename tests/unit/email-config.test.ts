import { describe, expect, it } from "vitest";
import { parseEmailConfig } from "@/lib/email/config";

describe("parseEmailConfig", () => {
  it("is off when the provider is unset or blank", () => {
    expect(parseEmailConfig({})).toEqual({ ok: true, config: null });
    expect(parseEmailConfig({ EMAIL_PROVIDER: "  " })).toEqual({ ok: true, config: null });
  });

  it("names the missing variable for each provider", () => {
    expect(parseEmailConfig({ EMAIL_PROVIDER: "fake" })).toEqual({ ok: false, invalid: ["EMAIL_FROM"] });
    expect(parseEmailConfig({ EMAIL_PROVIDER: "smtp", EMAIL_FROM: "a@b.example" })).toEqual({
      ok: false,
      invalid: ["SMTP_URL"],
    });
    expect(parseEmailConfig({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "a@b.example" })).toEqual({
      ok: false,
      invalid: ["RESEND_API_KEY"],
    });
    expect(parseEmailConfig({ EMAIL_PROVIDER: "other" })).toEqual({ ok: false, invalid: ["EMAIL_PROVIDER"] });
  });

  it("builds each config", () => {
    const from = "owner@northwind.example";
    expect(parseEmailConfig({ EMAIL_PROVIDER: "resend", EMAIL_FROM: from, RESEND_API_KEY: "k".repeat(24) })).toEqual({
      ok: true,
      config: { provider: "resend", from, apiKey: "k".repeat(24) },
    });
    expect(parseEmailConfig({ EMAIL_PROVIDER: "smtp", EMAIL_FROM: from, SMTP_URL: "smtp://mail.example:25" })).toEqual({
      ok: true,
      config: { provider: "smtp", from, url: "smtp://mail.example:25" },
    });
  });

  it("defaults the fake outbox folder and takes EMAIL_FAKE_DIR", () => {
    const base = { EMAIL_PROVIDER: "fake", EMAIL_FROM: "a@b.example" };
    expect(parseEmailConfig(base)).toEqual({
      ok: true,
      config: { provider: "fake", from: "a@b.example", dir: ".jobsmith/outbox" },
    });
    expect(parseEmailConfig({ ...base, EMAIL_FAKE_DIR: "/tmp/box" })).toMatchObject({
      config: { dir: "/tmp/box" },
    });
  });

  it("refuses the fake driver in a strict build", () => {
    expect(
      parseEmailConfig({ EMAIL_PROVIDER: "fake", EMAIL_FROM: "a@b.example", NODE_ENV: "production" }),
    ).toEqual({ ok: false, invalid: ["EMAIL_PROVIDER"] });
    expect(
      parseEmailConfig({
        EMAIL_PROVIDER: "fake",
        EMAIL_FROM: "a@b.example",
        NODE_ENV: "production",
        JOBSMITH_ALLOW_FAKE_DRIVERS: "true",
      }).ok,
    ).toBe(true);
  });
});
