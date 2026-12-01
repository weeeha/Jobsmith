import { features } from "@/lib/hosted/features";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// No session cookie is read: proxy.ts leaves this path out of its matcher (the
// proxy would buffer the raw body the signature covers), so the provider's
// signature is the only guard. Answers 404 with billing off, and loads
// lib/billing only when it is on.
export async function POST(request: Request): Promise<Response> {
  if (!features().billing) return new Response(null, { status: 404 });
  const { runWebhook } = await import("@/lib/billing/webhook-run");
  return runWebhook(request);
}
