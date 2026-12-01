import { NOTIFY_CHANNEL_NAMES, TELEGRAM_UPDATE_MODES, WEBHOOK_SECRET_MIN, type NotifyChannelName } from "./values";

// Operator variables this module reads (tests/unit/env-inventory.test.ts).
export const ENV_NAMES = ["NOTIFY_CHANNELS", "TELEGRAM_BOT_TOKEN", "TELEGRAM_UPDATES", "TELEGRAM_WEBHOOK_SECRET"] as const;

export type NotifyConfig = {
  channels: NotifyChannelName[];
  telegram: { token: string; updates: "poll" | "webhook"; webhookSecret: string | null } | null;
};

// Unset NOTIFY_CHANNELS means in-app only. A listed channel that is not set up fails boot by the
// variable's name, as parseAiConfig does; a blank value reads as unset.
export function parseNotifyConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: NotifyConfig } | { ok: false; invalid: string[] } {
  const invalid: string[] = [];
  const raw = source.NOTIFY_CHANNELS?.trim() ?? "";
  const channels: NotifyChannelName[] = [];
  for (const part of raw.split(",")) {
    const name = part.trim();
    if (name === "") continue;
    if (!(NOTIFY_CHANNEL_NAMES as readonly string[]).includes(name)) {
      if (!invalid.includes("NOTIFY_CHANNELS")) invalid.push("NOTIFY_CHANNELS");
      continue;
    }
    if (!channels.includes(name as NotifyChannelName)) channels.push(name as NotifyChannelName);
  }

  const updatesRaw = source.TELEGRAM_UPDATES?.trim() ?? "";
  if (updatesRaw !== "" && !(TELEGRAM_UPDATE_MODES as readonly string[]).includes(updatesRaw)) invalid.push("TELEGRAM_UPDATES");
  const updates = updatesRaw === "webhook" ? "webhook" : "poll";

  let telegram: NotifyConfig["telegram"] = null;
  if (channels.includes("telegram")) {
    const token = source.TELEGRAM_BOT_TOKEN?.trim() ?? "";
    if (token === "") invalid.push("TELEGRAM_BOT_TOKEN");
    const secret = source.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
    if (updates === "webhook" && secret.length < WEBHOOK_SECRET_MIN) invalid.push("TELEGRAM_WEBHOOK_SECRET");
    if (token !== "") telegram = { token, updates, webhookSecret: updates === "webhook" ? secret : null };
  }
  if (channels.includes("email") && !source.EMAIL_PROVIDER?.trim()) invalid.push("EMAIL_PROVIDER");

  if (invalid.length > 0) return { ok: false, invalid };
  return { ok: true, config: { channels, telegram } };
}
