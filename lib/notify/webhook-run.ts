import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { logFeedError } from "@/lib/feed/log";
import type { NotifyConfig } from "./config";
import { handleTelegramUpdate } from "./telegram/link";
import { turnEmailDigestsOff, verifyUnsubscribeToken } from "./unsubscribe";
import { readCappedBody, verifyWebhookSecret } from "./webhook";

// The logic of the two cookieless routes, with config, db and clock passed in so a test can call it
// with a Request and no environment. Neither function reads a session, and neither ever redirects.

export type TelegramWebhookDeps = {
  config: NotifyConfig;
  db: () => Db;
  reply: (chatId: string, text: string) => Promise<void>;
  now: () => Date;
};

// 404 when the instance is not in webhook mode or the secret is unset, 401 on a wrong or missing
// header, and 200 for everything after that (Telegram retries anything else for a day).
export async function runTelegramWebhook(request: Request, deps: TelegramWebhookDeps): Promise<Response> {
  const telegram = deps.config.telegram;
  if (!telegram || telegram.updates !== "webhook" || !telegram.webhookSecret) return new Response(null, { status: 404 });
  if (!verifyWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"), telegram.webhookSecret)) {
    return new Response(null, { status: 401 });
  }
  try {
    const raw = await readCappedBody(request);
    if (raw === null) return new Response(null, { status: 200 });
    let update: unknown;
    try {
      update = JSON.parse(raw);
    } catch {
      return new Response(null, { status: 200 });
    }
    await handleTelegramUpdate(deps.db(), update, { reply: deps.reply, now: deps.now, configured: deps.config.channels });
  } catch (error) {
    logFeedError(null, error);
  }
  return new Response(null, { status: 200 });
}

export type UnsubscribeDeps = { secret: string; db: () => Db };

// The user id comes from the verified token and from nowhere else; the body and other parameters are
// never read. Only email digests can be turned off this way.
export async function runUnsubscribe(request: Request, deps: UnsubscribeDeps): Promise<Response> {
  const token = new URL(request.url).searchParams.get("t");
  const verified = token ? verifyUnsubscribeToken(token, deps.secret) : null;
  if (!verified) return new Response(null, { status: 404 });
  try {
    await turnEmailDigestsOff(scoped(deps.db(), verified.userId));
  } catch (error) {
    logFeedError(null, error);
    return new Response(null, { status: 500 });
  }
  return new Response("You will not get the email digest any more.", {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
