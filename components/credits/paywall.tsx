import * as React from "react";

import { cn } from "@/lib/utils";

// Stand-in for the Super AI registry item `paywall` (see credits.tsx): the
// reason a paid action is unavailable, with at most one way forward. It states a
// fact; it never nags.

export function PaywallPiece({
  title,
  detail,
  action,
  className,
}: {
  title: string;
  detail?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="paywall"
      role="group"
      aria-label={title}
      className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted p-3 text-sm", className)}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-medium text-foreground">{title}</p>
        {detail ? <p className="break-words text-muted-foreground">{detail}</p> : null}
      </div>
      {action}
    </div>
  );
}
