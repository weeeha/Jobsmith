import type { Scoped } from "@/lib/db/scoped";
import { BELL_LIST_LIMIT, type BellState } from "./bell";

// The caller's last 20 notifications and the unread count: the one read behind the bell.
export async function loadBellState(s: Scoped): Promise<BellState> {
  const [rows, unread] = await Promise.all([s.notification.listRecent(BELL_LIST_LIMIT), s.notification.unreadCount()]);
  return {
    unread,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      href: r.href,
      read: r.readAt !== null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
