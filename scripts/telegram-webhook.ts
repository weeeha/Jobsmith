// pnpm telegram:webhook [--remove]: registers (or removes) the Telegram webhook for this deployment.
// Run it once against the deployment's environment after setting TELEGRAM_UPDATES=webhook. It prints one
// status line and never the bot token.
import { buildWebhookRequest } from "@/lib/notify/webhook-request";

async function main(): Promise<void> {
  const remove = process.argv.includes("--remove");
  let request;
  try {
    request = buildWebhookRequest(
      { APP_URL: process.env.APP_URL, TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET },
      remove,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Bad configuration.");
    process.exitCode = 1;
    return;
  }
  try {
    const response = await fetch(request.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(15_000),
    });
    const ok = response.ok && ((await response.json().catch(() => null)) as { ok?: boolean } | null)?.ok === true;
    console.info(ok ? (remove ? "Webhook removed." : "Webhook set.") : `Telegram refused the request (status ${response.status}).`);
    if (!ok) process.exitCode = 1;
  } catch {
    console.error("Telegram could not be reached.");
    process.exitCode = 1;
  }
}

void main();
