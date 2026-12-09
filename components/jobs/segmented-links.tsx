import type * as React from "react";
import Link from "next/link";

import { SEGMENTED_GROUP_CLASS } from "@/components/segmented";
import { cn } from "@/lib/utils";

// The segmented switch's look for a set of links, where each choice is its own
// address (a view, a calendar range). The current one is raised like a pressed
// segment and carries aria-current="page" instead of aria-pressed. Same
// classes as SEGMENTED_ITEM_CLASS with the state read from aria-current.
const ITEM_CLASS =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-base ease-standard motion-safe:active:translate-y-px outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-lift dark:aria-[current=page]:bg-surface-tertiary dark:aria-[current=page]:shadow-none [&_svg]:size-4 [&_svg]:shrink-0";

export type SegmentedLink = {
  href: string;
  label: string;
  current: boolean;
  icon?: React.ReactNode;
};

/**
 * `compactLabels` keeps only the icons under 640px; the label stays in the
 * link for screen readers, and the tooltip names it for sighted users.
 */
export function SegmentedLinks({
  label,
  links,
  compactLabels = false,
  className,
}: {
  /** The nav's accessible name ("Views", "Range"). */
  label: string;
  links: SegmentedLink[];
  compactLabels?: boolean;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("inline-flex", SEGMENTED_GROUP_CLASS, className)}>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.current ? "page" : undefined}
          title={compactLabels ? link.label : undefined}
          className={cn(ITEM_CLASS, compactLabels && "max-sm:px-2")}
        >
          {link.icon}
          <span className={cn(compactLabels && "max-sm:sr-only")}>{link.label}</span>
        </Link>
      ))}
    </nav>
  );
}
