"use server";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import type { BellState } from "@/lib/notify/bell";
import { loadBellState } from "@/lib/notify/bell-state";

// The bell's three actions. Each starts with requireUser and reads only the caller's rows.
export async function bellStateAction(): Promise<BellState> {
  const user = await requireUser();
  return loadBellState(scopedFor(user.id));
}

export async function markReadAction(id: string): Promise<BellState> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  await s.notification.markRead(id, new Date());
  return loadBellState(s);
}

export async function markAllReadAction(): Promise<BellState> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  await s.notification.markAllRead(new Date());
  return loadBellState(s);
}
