import { execFileSync } from "node:child_process";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";

// Needs a Stripe account in test mode, the Stripe CLI signed in to it, a running
// app with the test keys and `stripe listen --forward-to <APP_URL>/api/billing/webhook`
// going in another terminal. Set JOBSMITH_LIVE_STRIPE=1 and DATABASE_URL (the
// running app's database). Skipped everywhere else, including CI.
const live = process.env.JOBSMITH_LIVE_STRIPE === "1" && Boolean(process.env.DATABASE_URL);

const TYPES = ["checkout.session.completed", "customer.subscription.updated", "invoice.paid", "invoice.payment_failed"] as const;

describe.skipIf(!live)("live stripe triggers", () => {
  it("each triggered event leaves a billing_event row, and resending one changes nothing", async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const count = async () => Number((await pool.query("select count(*) from billing_event where provider = 'stripe'")).rows[0].count);
      const before = await count();
      for (const type of TYPES) execFileSync("stripe", ["trigger", type], { stdio: "inherit" });
      // The forwarder delivers within a few seconds.
      await new Promise((resolve) => setTimeout(resolve, 8000));
      const rows = (
        await pool.query("select event_id, type, outcome from billing_event where provider = 'stripe' order by processed_at desc limit 20")
      ).rows as { event_id: string; type: string; outcome: string }[];
      expect(await count()).toBeGreaterThan(before);
      for (const row of rows) expect(["applied", "unknown_customer", "ignored"]).toContain(row.outcome);
      const mapped = new Set(rows.map((r) => r.type));
      for (const type of ["checkout_completed", "subscription_changed", "invoice_paid", "invoice_failed"]) expect(mapped.has(type), type).toBe(true);

      const afterTriggers = await count();
      execFileSync("stripe", ["events", "resend", rows[0].event_id], { stdio: "inherit" });
      await new Promise((resolve) => setTimeout(resolve, 5000));
      expect(await count()).toBe(afterTriggers);
    } finally {
      await pool.end();
    }
  }, 90_000);
});
