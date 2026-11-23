import { env } from "@/lib/env";
import { createFakeChannel } from "./channels/fake";
import type { ChannelDriver } from "./channels/driver";
import { createTelegramDriver } from "./channels/telegram";
import type { NotifyChannelName } from "./values";
import type { NotifyDeps } from "./write";

// One fake channel per process: its record is what a test reads back.
let fake: ReturnType<typeof createFakeChannel> | undefined;
export function processFakeChannel(): ReturnType<typeof createFakeChannel> {
  fake ??= createFakeChannel();
  return fake;
}

// The channels the environment configures. Telegram and email drivers join in their own tasks.
export function notifyDeps(): NotifyDeps {
  let config: NotifyDeps["config"] = { channels: [], telegram: null };
  let appUrl = "http://localhost:3000";
  try {
    const e = env();
    config = e.NOTIFY;
    appUrl = e.APP_URL;
  } catch {
    // No usable environment (a script, a test): in-app only.
  }
  const drivers: Partial<Record<NotifyChannelName, ChannelDriver>> = {};
  if (config.channels.includes("fake")) drivers.fake = processFakeChannel();
  if (config.telegram) drivers.telegram = createTelegramDriver({ token: config.telegram.token });
  return { config, drivers, now: () => new Date(), appUrl };
}
