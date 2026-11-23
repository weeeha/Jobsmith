import { describe, expect, it } from "vitest";
import { parseNotifyConfig } from "@/lib/notify/config";

const SECRET = "s".repeat(32);
const TOKEN = "t".repeat(24);

describe("parseNotifyConfig", () => {
  it("unset NOTIFY_CHANNELS means in-app only", () => {
    expect(parseNotifyConfig({})).toEqual({ ok: true, config: { channels: [], telegram: null } });
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "  " })).toEqual({ ok: true, config: { channels: [], telegram: null } });
  });

  it("reads a comma list, trims it and drops duplicates", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: " fake , fake" })).toEqual({ ok: true, config: { channels: ["fake"], telegram: null } });
  });

  it("an unknown name is invalid [NOTIFY_CHANNELS]", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "fake,sms" })).toEqual({ ok: false, invalid: ["NOTIFY_CHANNELS"] });
  });

  it("telegram without TELEGRAM_BOT_TOKEN is invalid [TELEGRAM_BOT_TOKEN]", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "telegram" })).toEqual({ ok: false, invalid: ["TELEGRAM_BOT_TOKEN"] });
  });

  it("email without EMAIL_PROVIDER is invalid [EMAIL_PROVIDER]", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "email" })).toEqual({ ok: false, invalid: ["EMAIL_PROVIDER"] });
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "email", EMAIL_PROVIDER: "fake" })).toMatchObject({ ok: true });
  });

  it("TELEGRAM_UPDATES defaults to poll and needs no secret there", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: TOKEN })).toEqual({
      ok: true,
      config: { channels: ["telegram"], telegram: { token: TOKEN, updates: "poll", webhookSecret: null } },
    });
  });

  it("webhook needs TELEGRAM_WEBHOOK_SECRET of 32 or more characters", () => {
    const base = { NOTIFY_CHANNELS: "telegram", TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_UPDATES: "webhook" };
    expect(parseNotifyConfig(base)).toEqual({ ok: false, invalid: ["TELEGRAM_WEBHOOK_SECRET"] });
    expect(parseNotifyConfig({ ...base, TELEGRAM_WEBHOOK_SECRET: "s".repeat(31) })).toEqual({ ok: false, invalid: ["TELEGRAM_WEBHOOK_SECRET"] });
    expect(parseNotifyConfig({ ...base, TELEGRAM_WEBHOOK_SECRET: SECRET })).toMatchObject({
      ok: true,
      config: { telegram: { updates: "webhook", webhookSecret: SECRET } },
    });
  });

  it("a TELEGRAM_UPDATES value other than poll or webhook is invalid", () => {
    expect(parseNotifyConfig({ TELEGRAM_UPDATES: "push" })).toEqual({ ok: false, invalid: ["TELEGRAM_UPDATES"] });
  });

  it("fake needs nothing, and an unlisted telegram channel ignores its variables", () => {
    expect(parseNotifyConfig({ NOTIFY_CHANNELS: "fake" })).toEqual({ ok: true, config: { channels: ["fake"], telegram: null } });
    expect(parseNotifyConfig({ TELEGRAM_BOT_TOKEN: TOKEN })).toEqual({ ok: true, config: { channels: [], telegram: null } });
  });
});
