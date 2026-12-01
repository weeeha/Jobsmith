"use client";

import * as React from "react";

import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { REFRESH_COPY } from "./research-copy";

/** "Refresh requested 2 Nov" with Cancel, shown while a request is open on the latest version. */
export function RefreshNotice(props: {
  at: Date;
  appliedToVersion: number | null;
  pending: boolean;
  onCancel: () => void;
}): React.ReactElement {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <p className="break-words">
        {REFRESH_COPY.requested} <LocalTime value={props.at} mode="date" />
      </p>
      {props.appliedToVersion !== null ? <p className="break-words">{REFRESH_COPY.appliedToLatest(props.appliedToVersion)}</p> : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={REFRESH_COPY.cancelLabel}
        disabled={props.pending}
        onClick={props.onCancel}
      >
        {REFRESH_COPY.cancel}
      </Button>
    </div>
  );
}
