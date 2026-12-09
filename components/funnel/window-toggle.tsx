import Link from "next/link";

import type { FunnelWindow } from "@/lib/funnel/types";
import { cn } from "@/lib/utils";

const OPTIONS: { window: FunnelWindow; label: string }[] = [
  { window: "search", label: "This search" },
  { window: "90d", label: "Last 90 days" },
  { window: "all", label: "All time" },
];

/** The track of a segmented switch made of links. */
export const SWITCH_TRACK_CLASS = "flex w-fit flex-wrap gap-0.5 rounded-lg bg-surface-fill p-0.75";

/** One link of a segmented switch: the current one is raised on the card surface. */
export function switchLinkClass(active: boolean): string {
  return cn(
    "inline-flex h-7 items-center rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-base ease-standard hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    active && "bg-card text-foreground shadow-lift dark:bg-surface-tertiary dark:shadow-none",
  );
}

/**
 * Three links to `?window=`, the active one marked with `aria-current`. "This search" is off until a start date is set.
 * `query` holds the page's other address values, so changing the window keeps them.
 */
export function WindowToggle({
  current,
  basePath,
  searchEnabled,
  query,
}: {
  current: FunnelWindow;
  basePath: string;
  searchEnabled: boolean;
  query?: Record<string, string>;
}) {
  return (
    // The segmented switch from the look-and-feel draft, as links: the
    // current window is raised on the card surface.
    <nav aria-label="Window" className={SWITCH_TRACK_CLASS}>
      {OPTIONS.map((option) => {
        const active = option.window === current;
        const className = switchLinkClass(active);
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
            href={`${basePath}?${new URLSearchParams({ window: option.window, ...query }).toString()}`}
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
