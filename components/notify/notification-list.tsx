"use client";

import Link from "next/link";

import { LocalTime } from "@/components/local-time";
import type { BellEntry } from "@/lib/notify/bell";
import { cn } from "@/lib/utils";

// The last 20 entries. An entry is a link: following it marks it read.
export function NotificationList({ items, onOpen }: { items: BellEntry[]; onOpen: (entry: BellEntry) => void }) {
  if (items.length === 0) return <p className="px-1 py-2 text-muted-foreground">Nothing yet.</p>;
  return (
    <ul className="flex max-h-96 flex-col overflow-y-auto">
      {items.map((entry) => (
        <li key={entry.id} className="border-b border-border last:border-b-0">
          <Link
            href={entry.href}
            onClick={() => onOpen(entry)}
            className="flex flex-col gap-0.5 rounded-sm px-1 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className={cn("break-words text-foreground", entry.read ? "font-normal" : "font-medium")}>
              {entry.read ? null : <span className="sr-only">Unread. </span>}
              {entry.title}
            </span>
            {entry.body ? <span className="line-clamp-2 whitespace-pre-line break-words text-muted-foreground">{entry.body}</span> : null}
            <span className="text-xs text-muted-foreground">
              <LocalTime value={entry.createdAt} mode="datetime" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
