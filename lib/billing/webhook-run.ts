import { getDb } from "@/lib/db/client";
import { getEmailDriver } from "@/lib/email";
import { paymentFailedAfterCommit } from "./emails";
import { applyBillingEvent } from "./webhook-apply";
import { getBillingDriver } from "./index";
import { handleWebhook } from "./webhook";
import { WEBHOOK_MAX_BYTES } from "./driver";

// The webhook of this running copy: its database and its driver. The route calls
// this, so app/ never imports the database client.
export async function runWebhook(request: Request): Promise<Response> {
  const driver = getBillingDriver();
  if (!driver) return new Response(null, { status: 404 });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > WEBHOOK_MAX_BYTES) return new Response(null, { status: 413 });
  const rawBody = await readCapped(request);
  if (rawBody === null) return new Response(null, { status: 413 });
  const db = getDb();
  const { status } = await handleWebhook(
    db,
    driver,
    { rawBody, headers: request.headers },
    {
      now: () => new Date(),
      apply: applyBillingEvent,
      // The payment-failed mail goes out once the change is committed.
      afterCommit: paymentFailedAfterCommit({ db, email: getEmailDriver(), now: () => new Date() }),
    },
  );
  return new Response(null, { status });
}

// The raw text, because the signature covers the exact bytes. Null once it passes the cap.
async function readCapped(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > WEBHOOK_MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
