"use client";

import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FEED_COPY, snoozeDaysLabel } from "@/lib/feed/messages";
import { SNOOZE_DAYS } from "@/lib/feed/values";

// A group's menu: Snooze source (1, 7 or 30 days), Mark group seen and, for a company, Stop tracking.
export function GroupMenu({
  label,
  canSnooze,
  canStop,
  onSnooze,
  onMarkSeen,
  onStop,
}: {
  label: string;
  canSnooze: boolean;
  canStop: boolean;
  onSnooze: (days: number) => void;
  onMarkSeen: () => void;
  onStop: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`} />}>
        <MoreHorizontal aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {canSnooze ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>{FEED_COPY.snoozeSource}</DropdownMenuLabel>
            {SNOOZE_DAYS.map((days) => (
              <DropdownMenuItem key={days} onClick={() => onSnooze(days)}>
                {snoozeDaysLabel(days)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </DropdownMenuGroup>
        ) : null}
        <DropdownMenuItem onClick={onMarkSeen}>{FEED_COPY.markGroupSeen}</DropdownMenuItem>
        {canStop ? (
          <DropdownMenuItem variant="destructive" onClick={onStop}>
            {FEED_COPY.stopTracking}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
