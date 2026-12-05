import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/tone";

/**
 * The tinted square behind a section's icon. Decorative: the heading next to
 * it names the section. Grows with the Spacious style (28px, then 44px).
 */
export function SectionTile({ icon: Icon, tone, className }: { icon: LucideIcon; tone: Tone; className?: string }) {
  return (
    <span
      data-slot="section-tile"
      data-tone={tone}
      aria-hidden
      className={cn(
        "inline-flex size-7 flex-none items-center justify-center rounded-lg tone-tile spacious:size-9 spacious:rounded-well",
        className,
      )}
    >
      <Icon className="size-4 spacious:size-5" strokeWidth={2} />
    </span>
  );
}

/**
 * A section heading with its icon tile in front: the job page's Fit, Posting,
 * Pay and Company. The heading keeps its own level and id, so landmarks and
 * aria-labelledby work as before.
 */
export function SectionHead({
  icon,
  tone,
  id,
  as: Heading = "h2",
  children,
  className,
}: {
  icon: LucideIcon;
  tone: Tone;
  id?: string;
  as?: "h2" | "h3";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5 spacious:gap-3", className)}>
      <SectionTile icon={icon} tone={tone} />
      <Heading id={id} className="text-base font-semibold text-foreground spacious:text-xl">
        {children}
      </Heading>
    </div>
  );
}
