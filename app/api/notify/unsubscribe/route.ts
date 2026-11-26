import { unsubscribeFromEnv } from "@/lib/notify/webhook-env";

export const dynamic = "force-dynamic";

// One-click unsubscribe (RFC 8058): a mail client posts here with no cookie. The signed token in the
// query is the only credential; see runUnsubscribe.
export async function POST(request: Request): Promise<Response> {
  return unsubscribeFromEnv(request);
}
