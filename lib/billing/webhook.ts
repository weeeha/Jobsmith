import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { billingEvent, type BillingEventOutcome } from "@/lib/db/schema/hosted";
import { WEBHOOK_MAX_BYTES, type BillingDriver, type BillingEvent, type ProviderSubscription } from "./driver";

export type ApplyResult = { outcome: BillingEventOutcome; userId: string | null };
export type ApplyEvent = (tx: Db, event: BillingEvent, provider: ProviderSubscription | null, now: Date) => Promise<ApplyResult>;

export type WebhookInput = { rawBody: string; headers: Headers };
export type WebhookDeps = {
  now: () => Date;
  apply: ApplyEvent;
  // Runs only after the transaction committed, for a delivery that applied the
  // event (never for a replay). A failure here is swallowed: the event is stored.
  afterCommit?: (info: { event: BillingEvent; result: ApplyResult }) => Promise<void>;
};

/**
 * Handles one webhook delivery. The order matters:
 * size, signature, an early look for an event already stored, the provider's
 * current subscription (a read, outside the transaction), then one transaction
 * that claims the event id and applies it. A processing error rolls the claim
 * back and answers 500, so the provider retries.
 *
 * The state written is the provider's current state, not the event's order, so
 * a late older event cannot undo a newer one.
 */
export async function handleWebhook(
  db: Db,
  driver: BillingDriver,
  input: WebhookInput,
  deps: WebhookDeps,
): Promise<{ status: 200 | 401 | 413 | 500 }> {
  if (Buffer.byteLength(input.rawBody, "utf8") > WEBHOOK_MAX_BYTES) return { status: 413 };
  const verified = driver.verifyWebhook(input.rawBody, input.headers);
  if (!verified.ok) return { status: verified.code === "bad_signature" ? 401 : 200 };
  const event = verified.data;
  try {
    const seen = await db
      .select({ id: billingEvent.id })
      .from(billingEvent)
      .where(and(eq(billingEvent.provider, driver.name), eq(billingEvent.eventId, event.eventId)))
      .limit(1);
    if (seen.length > 0) return { status: 200 };

    let provider: ProviderSubscription | null = null;
    if (event.subscriptionId) {
      const read = await driver.getSubscription(event.subscriptionId);
      if (!read.ok) throw new Error(`provider read failed: ${read.code}`);
      provider = read.data;
    }

    const now = deps.now();
    let applied: ApplyResult | null = null;
    await db.transaction(async (tx) => {
      const claimed = await tx
        .insert(billingEvent)
        .values({
          provider: driver.name,
          eventId: event.eventId,
          type: event.type,
          providerCreatedAt: event.createdAt,
          outcome: "ignored",
          processedAt: now,
        })
        .onConflictDoNothing({ target: [billingEvent.provider, billingEvent.eventId] })
        .returning({ id: billingEvent.id });
      // A concurrent delivery of the same event won the claim.
      if (claimed.length === 0) return;
      const result = await deps.apply(tx, event, provider, now);
      await tx
        .update(billingEvent)
        .set({ outcome: result.outcome, userId: result.userId })
        .where(eq(billingEvent.id, claimed[0].id));
      applied = result;
    });
    if (applied && deps.afterCommit) {
      await deps.afterCommit({ event, result: applied }).catch(() => {
        console.warn(`[billing] after_commit_failed type=${event.type}`);
      });
    }
    return { status: 200 };
  } catch (error) {
    // Constructor name and code only: no payloads, ids or addresses in the log.
    const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
    console.error(`[billing] webhook_failed type=${event.type} error=${(error as Error)?.constructor?.name ?? "Error"}${typeof code === "string" ? ` code=${code}` : ""}`);
    return { status: 500 };
  }
}

// Until the transitions exist the handler only records the event.
export const recordOnly: ApplyEvent = async () => ({ outcome: "ignored", userId: null });
