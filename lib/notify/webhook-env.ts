import { getDb } from "@/lib/db/client";
import { env } from "@/lib/env";
import { createTelegramDriver } from "./channels/telegram";
import { runTelegramWebhook, runUnsubscribe } from "./webhook-run";

// The two routes bind the live environment here, so app/ never imports the database client.
export function telegramWebhookFromEnv(request: Request): Promise<Response> {
  const config = env().NOTIFY;
  return runTelegramWebhook(request, {
    config,
    db: getDb,
    reply: (chatId, text) => createTelegramDriver({ token: config.telegram?.token ?? "" }).reply(chatId, text),
    now: () => new Date(),
  });
}

export function unsubscribeFromEnv(request: Request): Promise<Response> {
  return runUnsubscribe(request, { secret: env().BETTER_AUTH_SECRET, db: getDb });
}
