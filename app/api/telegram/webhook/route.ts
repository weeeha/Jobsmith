import { telegramWebhookFromEnv } from "@/lib/notify/webhook-env";

export const dynamic = "force-dynamic";

// No session is read: proxy.ts leaves this path out of its matcher, so the secret header checked in
// runTelegramWebhook is the only guard.
export async function POST(request: Request): Promise<Response> {
  return telegramWebhookFromEnv(request);
}
