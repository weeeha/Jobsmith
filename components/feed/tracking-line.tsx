"use client";

import * as React from "react";

import { checkNowAction, stopTrackingAction } from "@/app/(app)/companies/actions";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import type { TrackingView } from "@/lib/feed/tracking";

const HEALTH_LABEL: Record<TrackingView["health"], string> = {
  ok: "Working",
  warning: "Check failed",
  failing: "Failing",
  unsupported: "Not readable",
};

// One line under a tracked company: the reader, the last check, the counts, the health in words
// (never by colour alone) and the actions (spec 5.1, 6).
export function TrackingLine({ companyId, companyName, view }: { companyId: string; companyName: string; view: TrackingView }) {
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [notice, setNotice] = React.useState<string | null>(null);
  const unsupported = view.health === "unsupported";

  function checkNow() {
    startTransition(async () => {
      const result = await checkNowAction(view.sourceId);
      const message = result?.ok ? result.data.message : (result?.message ?? "Something went wrong.");
      setNotice(message);
      announce(message);
    });
  }
  function stop() {
    startTransition(async () => {
      const result = await stopTrackingAction(companyId);
      announce(result?.ok ? `Stopped tracking ${companyName}.` : (result?.message ?? "Something went wrong."));
    });
  }

  return (
    <div data-slot="tracking-line" className="flex flex-col gap-2 border-t border-border pt-3 text-sm">
      <p className="break-words text-muted-foreground">
        <span className="font-medium text-foreground">{view.reader}</span>
        {" · "}
        {view.lastCheck ? (
          <>
            Checked <LocalTime value={view.lastCheck} mode="datetime" />
          </>
        ) : (
          "Not checked yet"
        )}
        {unsupported ? null : (
          <>
            {" · "}
            {view.openRoles} open{" · "}
            {view.matchingRoles} match
          </>
        )}
        {" · "}
        <span>{HEALTH_LABEL[view.health]}</span>
      </p>
      {view.healthLine ? (
        <p className={view.health === "ok" ? "text-muted-foreground" : "break-words text-foreground"}>{view.healthLine}</p>
      ) : null}
      {notice ? (
        <p role="status" className="break-words text-muted-foreground">
          {notice}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {unsupported ? (
          view.openCareersUrl ? (
            <a
              href={view.openCareersUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Open careers page
            </a>
          ) : null
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={checkNow} disabled={pending || !view.canCheckNow}>
            Check now
          </Button>
        )}
        {!unsupported && !view.canCheckNow ? <span className="text-muted-foreground">Checked a moment ago</span> : null}
        <TrackCompanyDialog mode="edit" companyId={companyId} companyName={companyName} initialLink={view.openCareersUrl ?? ""} triggerLabel="Edit link" />
        <Button type="button" variant="ghost" size="sm" onClick={stop} disabled={pending}>
          Stop tracking
        </Button>
      </div>
    </div>
  );
}
