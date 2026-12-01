"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import type { UrlResult } from "@/lib/billing/action-result";

// Upgrade opens Checkout for Standard; Manage billing opens the portal, where a
// paid account changes plan, updates its card or cancels. Stripe's page is a
// plain navigation.
export function BillingButtons({
  paid,
  startCheckout,
  openPortal,
}: {
  paid: boolean;
  startCheckout: (plan: "standard" | "plus") => Promise<UrlResult>;
  openPortal: () => Promise<UrlResult>;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function go(run: () => Promise<UrlResult>) {
    setBusy(true);
    setError(null);
    const result = await run();
    if (result.ok) {
      window.location.assign(result.url);
      return;
    }
    setError(result.message);
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {paid ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => go(openPortal)}>
            Manage billing
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => go(() => startCheckout("standard"))}>
              Upgrade
            </Button>
            <a href="/pricing" className="text-sm underline underline-offset-4">
              Compare plans
            </a>
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
