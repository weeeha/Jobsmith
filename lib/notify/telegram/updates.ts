import type { Db } from "@/lib/db/client";
import type { PassStep } from "@/lib/feed/steps";
import type { TelegramDriver } from "../channels/telegram";
import { notifyDeps } from "../deps";
import { handleTelegramUpdate } from "./link";

// Poll mode reads updates at the start of each pass (spec 5.11 Updates). It stores no offset: it reads,
// handles, then confirms with offset = last + 1 so the same updates are not read again. A 409 means
// another reader holds the bot; it is remembered for Settings and nothing else happens.
let lastConflictAt: Date | null = null;
export function telegramConflictSeen(): Date | null {
  return lastConflictAt;
}

export async function pollTelegramUpdates(
  db: Db,
  deps: { driver: TelegramDriver; now: () => Date; configured: readonly ("telegram" | "email" | "fake")[] },
): Promise<{ handled: number; conflict: boolean }> {
  const first = await deps.driver.getUpdates({});
  if (!first.ok) {
    if (first.code === "telegram_conflict") {
      lastConflictAt = deps.now();
      return { handled: 0, conflict: true };
    }
    return { handled: 0, conflict: false };
  }
  lastConflictAt = null;
  const updates = first.data;
  for (const update of updates) {
    await handleTelegramUpdate(db, update, {
      reply: (chatId, text) => deps.driver.reply(chatId, text),
      now: deps.now,
      configured: deps.configured,
    });
  }
  if (updates.length > 0) await deps.driver.getUpdates({ offset: Math.max(...updates.map((u) => u.update_id)) + 1 });
  return { handled: updates.length, conflict: false };
}

// The pre-step: only when Telegram is configured in poll mode.
export const telegramPollStep: PassStep = async (db, input, scheduleDeps) => {
  const deps = scheduleDeps.notify ?? notifyDeps();
  if (!deps.config.telegram || deps.config.telegram.updates !== "poll") return;
  const driver = deps.drivers.telegram as TelegramDriver | undefined;
  if (!driver || typeof driver.getUpdates !== "function") return;
  await pollTelegramUpdates(db, { driver, now: deps.now, configured: deps.config.channels });
  void input;
};
