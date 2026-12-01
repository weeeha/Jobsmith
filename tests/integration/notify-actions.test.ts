import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedNotification } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";

const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "", signedIn: true }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!harness.signedIn) throw new Error("NEXT_REDIRECT");
    return { id: harness.userId };
  },
}));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

import { bellStateAction, markAllReadAction, markReadAction } from "@/app/(app)/notify-actions";

afterEach(() => {
  harness.signedIn = true;
});

async function setup() {
  const { db, close } = await makeTestDb();
  harness.db = db;
  const user = await createTestUser(db, `bell-${Math.random().toString(36).slice(2)}@example.com`);
  const other = await createTestUser(db, `bell-o-${Math.random().toString(36).slice(2)}@example.com`);
  harness.userId = user.id;
  return { db, close, s: scoped(db, user.id), o: scoped(db, other.id) };
}

describe("bell actions", () => {
  it("bellStateAction returns the caller's last 20 and unread count, newest first", async () => {
    const { s, o, close } = await setup();
    try {
      for (let n = 0; n < 25; n++) await seedNotification(s, { title: `Batch ${n}`, createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)) });
      await seedNotification(o, { title: "Theirs" });
      const state = await bellStateAction();
      expect(state.unread).toBe(25);
      expect(state.items).toHaveLength(20);
      expect(state.items[0]).toMatchObject({ title: "Batch 24", href: "/feed", read: false });
      expect(state.items.map((i) => i.title)).not.toContain("Theirs");
    } finally {
      await close();
    }
  });

  it("markReadAction marks one entry and ignores another user's id; markAllReadAction clears the count", async () => {
    const { s, o, close } = await setup();
    try {
      const mine = await seedNotification(s);
      await seedNotification(s);
      const theirs = await seedNotification(o);
      expect((await markReadAction(mine.id)).unread).toBe(1);
      expect((await markReadAction(theirs.id)).unread).toBe(1);
      expect(await o.notification.unreadCount()).toBe(1);
      const all = await markAllReadAction();
      expect(all.unread).toBe(0);
      expect(all.items.every((i) => i.read)).toBe(true);
      expect(await o.notification.unreadCount()).toBe(1);
    } finally {
      await close();
    }
  });

  it("every action calls requireUser", async () => {
    harness.signedIn = false;
    await expect(bellStateAction()).rejects.toThrow("NEXT_REDIRECT");
    await expect(markReadAction("x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(markAllReadAction()).rejects.toThrow("NEXT_REDIRECT");
  });
});
