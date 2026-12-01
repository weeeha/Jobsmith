import { WEBHOOK_SECRET_MIN } from "./values";

const API = "https://api.telegram.org";

// The request `pnpm telegram:webhook` makes: register APP_URL/api/telegram/webhook with a secret
// header and only message updates, or remove it. The url carries the bot token, so the script prints
// a status line and never this value. Throws with variable names only.
export function buildWebhookRequest(
  env: { APP_URL?: string; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_WEBHOOK_SECRET?: string },
  remove: boolean,
): { url: string; body: Record<string, unknown> } {
  const token = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (token === "") throw new Error("TELEGRAM_BOT_TOKEN is not set.");
  if (remove) return { url: `${API}/bot${token}/deleteWebhook`, body: { drop_pending_updates: false } };
  const appUrl = env.APP_URL?.trim().replace(/\/+$/, "") ?? "";
  if (appUrl === "") throw new Error("APP_URL is not set.");
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (secret.length < WEBHOOK_SECRET_MIN) throw new Error(`TELEGRAM_WEBHOOK_SECRET must be at least ${WEBHOOK_SECRET_MIN} characters.`);
  return {
    url: `${API}/bot${token}/setWebhook`,
    body: { url: `${appUrl}/api/telegram/webhook`, secret_token: secret, allowed_updates: ["message"] },
  };
}
