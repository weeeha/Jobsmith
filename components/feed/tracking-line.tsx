"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

import { checkNowAction, stopTrackingAction } from "@/app/(app)/companies/actions";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CARD_ACTIONS_CLASS } from "@/components/card-actions";
import { Ellipsis } from "lucide-react";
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
  // A failed check needs attention, so its actions stay in view at rest
  // (and on touch), instead of waiting for hover.
  const attention = view.health === "warning" || view.health === "failing";
  const [editOpen, setEditOpen] = React.useState(false);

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
      {/* Always two lines, each cut rather than wrapped, so a tracked card and an untracked one
          beside it end on the same lines: what is read and what it found, then how the last check went. */}
      <p className="text-muted-foreground">
        <span className="block truncate">
          <span className="font-medium text-foreground">{view.reader}</span>
          {unsupported ? null : (
            <>
              {" · "}
              {view.openRoles} open{" · "}
              {view.matchingRoles} match
            </>
          )}
        </span>
        <span className="block truncate">
          <span>{HEALTH_LABEL[view.health]}</span>
          {" · "}
          {view.lastCheck ? (
            <>
              Checked <LocalTime value={view.lastCheck} mode="datetime" />
            </>
          ) : (
            "Not checked yet"
          )}
        </span>
      </p>
      {view.healthLine ? (
        <p className={view.health === "ok" ? "text-muted-foreground" : "break-words text-foreground"}>{view.healthLine}</p>
      ) : null}
      {notice ? (
        <p role="status" className="break-words text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {/* The actions show on hover and on keyboard focus inside the card
          (they stay in the tab order, so Tab reveals them), and the row keeps
          its height so the card never moves. A touch screen has no hover:
          the row is hidden there and one More button opens the same actions. */}
      <div role="group" aria-label={`Actions for ${companyName}`} className={cn("flex flex-wrap items-center gap-2", !attention && CARD_ACTIONS_CLASS)}>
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
      <div className={attention ? "hidden" : "hidden pointer-coarse:flex"}>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button type="button" variant="outline" size="touch" aria-label={`More actions for ${companyName}`} />}
          >
            <Ellipsis aria-hidden className="size-4" />
            More
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {unsupported ? (
              view.openCareersUrl ? (
                <DropdownMenuItem render={<a href={view.openCareersUrl} target="_blank" rel="noopener noreferrer nofollow" />}>
                  Open careers page
                </DropdownMenuItem>
              ) : null
            ) : (
              <DropdownMenuItem disabled={pending || !view.canCheckNow} onClick={checkNow}>
                Check now
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setEditOpen(true)}>Edit link</DropdownMenuItem>
            <DropdownMenuItem disabled={pending} onClick={stop}>
              Stop tracking
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <TrackCompanyDialog
          mode="edit"
          companyId={companyId}
          companyName={companyName}
          initialLink={view.openCareersUrl ?? ""}
          triggerLabel="Edit link"
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      </div>
    </div>
  );
}
