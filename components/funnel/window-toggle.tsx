import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { FunnelWindow } from "@/lib/funnel/types";
import { cn } from "@/lib/utils";

const OPTIONS: { window: FunnelWindow; label: string }[] = [
  { window: "search", label: "This search" },
  { window: "90d", label: "Last 90 days" },
  { window: "all", label: "All time" },
];

/** Three links to `?window=`, the active one marked with `aria-current`. "This search" is off until a start date is set. */
export function WindowToggle({
  current,
  basePath,
  searchEnabled,
}: {
  current: FunnelWindow;
  basePath: string;
  searchEnabled: boolean;
}) {
  return (
    <nav aria-label="Window" className="flex flex-wrap gap-2">
      {OPTIONS.map((option) => {
        const active = option.window === current;
        const className = cn(buttonVariants({ variant: active ? "secondary" : "outline", size: "sm" }));
        if (option.window === "search" && !searchEnabled) {
          return (
            <span key={option.window} aria-disabled="true" className={cn(className, "pointer-events-none opacity-50")}>
              {option.label}
            </span>
          );
        }
        return (
          <Link
            key={option.window}
            href={`${basePath}?window=${option.window}`}
            aria-current={active ? "page" : undefined}
            className={className}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}
