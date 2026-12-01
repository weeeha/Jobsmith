import Link from "next/link";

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
    // The segmented switch from the look-and-feel draft, as links: the
    // current window is raised on the card surface.
    <nav aria-label="Window" className="flex w-fit flex-wrap gap-0.5 rounded-lg bg-surface-fill p-0.75">
      {OPTIONS.map((option) => {
        const active = option.window === current;
        const className = cn(
          "inline-flex h-7 items-center rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-base ease-standard hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          active && "bg-card text-foreground shadow-lift dark:bg-surface-tertiary dark:shadow-none",
        );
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
