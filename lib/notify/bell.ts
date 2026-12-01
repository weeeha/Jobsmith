// The bell's words (spec 5.11 In-app): "9+" above nine, and a label that says the count.
export function unreadText(n: number): string {
  if (n <= 0) return "";
  return n > 9 ? "9+" : String(n);
}

export function unreadLabel(n: number): string {
  return n <= 0 ? "Notifications" : `Notifications, ${n} unread`;
}

export const BELL_LIST_LIMIT = 20;
export const BELL_REFRESH_MS = 60_000;

export type BellEntry = { id: string; title: string; body: string; href: string; read: boolean; createdAt: string };
export type BellState = { unread: number; items: BellEntry[] };
