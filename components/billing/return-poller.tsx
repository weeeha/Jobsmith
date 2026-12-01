"use client";

import * as React from "react";
import { PLAN_LABELS, type PlanName } from "@/lib/billing/plans";
import type { PlanReading } from "@/lib/billing/action-result";
import { CONFIRMING, WILL_UPDATE } from "@/lib/billing/messages";

export const RETURN_POLL_MS = 3000;
export const RETURN_POLL_MAX_MS = 60_000;

const paidNow = (r: PlanReading) => (r.plan === "standard" || r.plan === "plus") && r.status !== "canceled";

// The page Stripe sends people back to. It grants nothing: it only waits, up to
// a minute, for the webhook to change the subscription row, then shows the plan.
export function ReturnPoller({
  initial,
  readPlan,
  intervalMs = RETURN_POLL_MS,
  maxMs = RETURN_POLL_MAX_MS,
}: {
  initial: PlanReading;
  readPlan: () => Promise<PlanReading>;
  intervalMs?: number;
  maxMs?: number;
}) {
  const [reading, setReading] = React.useState<PlanReading>(initial);
  const [timedOut, setTimedOut] = React.useState(false);
  const done = paidNow(reading);

  React.useEffect(() => {
    if (done) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started >= maxMs) {
        clearInterval(timer);
        setTimedOut(true);
        return;
      }
      try {
        const next = await readPlan();
        setReading(next);
        if (paidNow(next)) clearInterval(timer);
      } catch {
        // A failed read is retried on the next beat.
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [done, intervalMs, maxMs, readPlan]);

  const label = (plan: PlanName) => PLAN_LABELS[plan];
  return (
    <p role="status" className="text-sm">
      {done ? `Your plan is ${label(reading.plan)}.` : timedOut ? WILL_UPDATE : CONFIRMING}
    </p>
  );
}
