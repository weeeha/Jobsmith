"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell as BellIcon } from "lucide-react";

import { bellStateAction, markAllReadAction, markReadAction } from "@/app/(app)/notify-actions";
import { useAnnounce } from "@/components/live-announcer";
import { NotificationList } from "@/components/notify/notification-list";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RAIL_ITEM_CLASS } from "@/components/shell/rail-classes";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { BELL_REFRESH_MS, unreadLabel, unreadText, type BellEntry, type BellState } from "@/lib/notify/bell";

// The notification bell (spec 5.11 In-app): a count that refreshes on mount, on window focus and
// every 60 seconds while the tab is visible; a popover with the last 20 entries.
/**
 * The notification bell. `placement="rail"` dresses the trigger for the dark
 * navigation rail (components/shell/app-rail.tsx) and opens the list to the
 * rail's right; the default is the phone top bar.
 */
export function Bell({ placement = "bar" }: { placement?: "bar" | "rail" }) {
  const inRail = placement === "rail";
  const router = useRouter();
  const announce = useAnnounce();
  const [state, setState] = React.useState<BellState>({ unread: 0, items: [] });
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    // A failed refresh keeps what the bell showed.
    const load = () =>
      void bellStateAction().then(
        (next) => {
          if (live) setState(next);
        },
        () => undefined,
      );
    load();
    window.addEventListener("focus", load);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, BELL_REFRESH_MS);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
      window.clearInterval(timer);
    };
  }, []);

  async function openEntry(entry: BellEntry) {
    setOpen(false);
    if (!entry.read) setState(await markReadAction(entry.id));
    router.push(entry.href);
  }

  async function markAll() {
    setState(await markAllReadAction());
    announce("All notifications marked read.");
  }

  const count = unreadText(state.unread);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" aria-label={unreadLabel(state.unread)} className={cn("relative", inRail && RAIL_ITEM_CLASS)} />}>
        <BellIcon aria-hidden="true" />
        {count ? (
          <span
            aria-hidden="true"
            className={cn(
              "absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full px-1 text-xs leading-4 font-medium",
              // On the rail the primary fill is the rail colour itself in light mode, so the count takes the rail's own pair.
              inRail ? "bg-text-on-rail text-surface-rail" : "bg-primary text-primary-foreground",
            )}
          >
            {count}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent side={inRail ? "right" : "bottom"} align="end" className="w-80">
        <PopoverHeader className="flex-row items-center justify-between gap-2">
          <PopoverTitle>Notifications</PopoverTitle>
          {state.unread > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => void markAll()}>
              Mark all read
            </Button>
          ) : null}
        </PopoverHeader>
        <NotificationList items={state.items} onOpen={(entry) => void openEntry(entry)} />
      </PopoverContent>
    </Popover>
  );
}
