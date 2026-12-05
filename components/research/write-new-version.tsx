"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { writeNewVersionAction } from "@/app/(app)/research-actions";
import { CostLine } from "@/components/credits/cost-line";
import { noteRunStarted } from "@/components/generate/started-runs";
import { RefusalNotice } from "@/components/credits/refusal-notice";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { REFRESH_COPY } from "./research-copy";

/**
 * The third way to refresh a fit brief: the app writes the new version
 * (Hosted's run). Shows what it costs when credits are on. The run is polled
 * and announced by the Write panel on the page, which the refresh below
 * brings up to date.
 */
export function WriteNewVersion(props: {
  slug: string;
  cost: { credits: number; balance: number } | null;
  onStarted?: () => void;
}): React.ReactElement {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const cannotPay = props.cost !== null && props.cost.balance < props.cost.credits;

  function write() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await writeNewVersionAction(props.slug);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        // Before the refresh: the run may be done by the time the page reads it again.
        noteRunStarted(result.data.runId);
        announce(REFRESH_COPY.announceWriting);
        router.refresh();
        props.onStarted?.();
      } catch (cause) {
        console.error("write new version failed", cause);
        setError(REFRESH_COPY.failed);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" variant="outline" disabled={pending || cannotPay} onClick={write}>
          {REFRESH_COPY.writeNew}
        </Button>
      </div>
      {props.cost && !cannotPay ? <CostLine credits={props.cost.credits} remaining={props.cost.balance} /> : null}
      {cannotPay ? <RefusalNotice code="no_credits" /> : null}
      {error ? (
        <p role="alert" className="break-words text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
