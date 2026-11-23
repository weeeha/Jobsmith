"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import type { UrlResult } from "@/lib/billing/action-result";

// Shown while a renewal has failed and the grace period has not ended.
export function PaymentBanner({ graceEndsAt, openPortal }: { graceEndsAt: Date | string; openPortal: () => Promise<UrlResult> }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function update() {
    setBusy(true);
    setError(null);
    const result = await openPortal();
    if (result.ok) {
      window.location.assign(result.url);
      return;
    }
    setError(result.message);
    setBusy(false);
  }

  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-border bg-muted px-4 py-2 text-sm">
      <p className="min-w-0 flex-1 break-words">
        Your last payment did not go through. Update your card by <LocalTime value={graceEndsAt} /> to keep your plan.
      </p>
      <Button type="button" size="sm" disabled={busy} onClick={update}>
        Update card
      </Button>
      {error ? <p role="alert" className="w-full text-destructive">{error}</p> : null}
    </div>
  );
}
