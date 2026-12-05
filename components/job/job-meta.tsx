import * as React from "react";
import { ArrowLeftRight, Banknote, Building, Flag, House, MapPin, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { WORK_MODE_LABELS } from "@/lib/pipeline/labels";
import { formatPayRange } from "@/lib/pipeline/pay";
import type { WorkMode } from "@/lib/pipeline/values";

const WORK_MODE_ICONS: Record<WorkMode, LucideIcon> = {
  remote: House,
  hybrid: ArrowLeftRight,
  onsite: Building,
};

export interface JobMetaFacts {
  location: string | null;
  workMode: WorkMode | null;
  compMin: number | null;
  compMax: number | null;
  compCurrency: string | null;
  /** The current stage's label; the chip that carries the accent colour. */
  stageLabel?: string | null;
}

type MetaChip = { key: string; icon: LucideIcon; label: string; accent?: boolean };

/** The chips the job page head shows, in order: place, work mode, pay and stage, each only when known. */
export function jobMetaChips(facts: JobMetaFacts): MetaChip[] {
  const pay = formatPayRange(facts.compMin, facts.compMax, facts.compCurrency);
  const location = facts.location?.trim() || null;
  const workMode = facts.workMode ? WORK_MODE_LABELS[facts.workMode] : null;
  // A posting whose place is just "Remote" would otherwise say it twice.
  const sameAsPlace = workMode !== null && location?.toLowerCase() === workMode.toLowerCase();
  const chips: Array<MetaChip | null> = [
    location ? { key: "location", icon: MapPin, label: location } : null,
    facts.workMode && workMode && !sameAsPlace ? { key: "work-mode", icon: WORK_MODE_ICONS[facts.workMode], label: workMode } : null,
    pay ? { key: "pay", icon: Banknote, label: pay } : null,
    facts.stageLabel?.trim() ? { key: "stage", icon: Flag, label: facts.stageLabel.trim(), accent: true } : null,
  ];
  return chips.filter((chip): chip is MetaChip => chip !== null);
}

/**
 * A row of facts about the job under its title, each a quiet chip with an
 * icon. The words carry the meaning; icons and the stage's accent colour only
 * help the eye. Renders nothing when no fact is known.
 */
export function JobMeta({ className, ...facts }: JobMetaFacts & { className?: string }) {
  const chips = jobMetaChips(facts);
  if (chips.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Job facts" className={cn("flex flex-wrap gap-1.5 spacious:gap-2", className)}>
      {chips.map(({ key, icon: Icon, label, accent }) => (
        <li
          key={key}
          data-chip={key}
          className={cn(
            "inline-flex h-6.5 max-w-full items-center gap-1.5 rounded-md bg-surface-fill px-2 text-sm font-medium spacious:h-8 spacious:rounded-lg spacious:px-3",
            accent ? "text-text-accent" : "text-muted-foreground",
          )}
        >
          <Icon aria-hidden className="size-3.5 flex-none spacious:size-4" />
          <span className="truncate">{label}</span>
        </li>
      ))}
    </ul>
  );
}
