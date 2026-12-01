import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import { seedOpportunity } from "../helpers/opportunity-fixture";

const harness = vi.hoisted(() => ({
  db: undefined as Db | undefined,
  userId: "",
  signedIn: true,
  revalidated: [] as string[],
  afterCallbacks: [] as (() => unknown)[],
}));

vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!harness.signedIn) throw new Error("NEXT_REDIRECT");
    return { id: harness.userId };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => harness.revalidated.push(path) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: (() => unknown) | Promise<unknown>) => harness.afterCallbacks.push(typeof task === "function" ? task : () => task),
}));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});
vi.mock("@/lib/fit/deps", () => ({ fitDeps: () => ({ ai: createFakeDriver(), now: () => new Date("2026-12-01T15:00:00Z") }) }));
vi.mock("@/lib/feed/deps", () => ({ feedFetch: () => async () => ({ ok: false, code: "network_error", message: "network_error" }) }));

import {
  addToBoardAction,
  dismissAction,
  loadMoreAction,
  markAllSeenAction,
  markGroupSeenAction,
  restoreAction,
  snoozeSourceAction,
  stopTrackingFromFeedAction,
} from "@/app/(app)/feed/actions";

afterEach(() => {
  harness.signedIn = true;
  harness.revalidated.length = 0;
  harness.afterCallbacks.length = 0;
});

async function setup() {
  const { db, close } = await makeTestDb();
  harness.db = db;
  harness.userId = (await createTestUser(db, `feed-actions-${Math.random().toString(36).slice(2)}@example.com`)).id;
  const s = scoped(db, harness.userId);
  await seedProfile(s);
  return { db, close, s, source: await seedFeedSource(s) };
}

describe("feed actions", () => {
  it("addToBoardAction returns the slug, revalidates /feed, / and /board, and queues scoring after the response", async () => {
    const { s, source, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: "About the job\nWe build tools." });
      const result = await addToBoardAction(item.id);
      expect(result).toMatchObject({ ok: true, message: "Added to your board.", data: { kind: "created" } });
      expect(harness.revalidated).toEqual(expect.arrayContaining(["/feed", "/", "/board"]));
      expect(harness.afterCallbacks).toHaveLength(1);
      await harness.afterCallbacks[0]();
      const job = (await s.opportunity.listActiveForDedupe())[0];
      expect((await s.opportunity.getById(job.id))!.fitStatus).toBe("done");
    } finally {
      await close();
    }
  });

  it("an item already on the board answers with that message", async () => {
    const { s, source, close } = await setup();
    try {
      await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      const item = await seedFeedItem(s, source.id, { postingMd: "x", roleTitle: "Product Designer", companyName: "Northwind Traders" });
      const result = await addToBoardAction(item.id);
      expect(result).toMatchObject({ ok: true, message: "This job is already on your board.", data: { kind: "already_on_board" } });
      expect(harness.afterCallbacks).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("dismissAction and restoreAction round-trip, and seen actions count what they marked", async () => {
    const { s, source, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id);
      expect(await dismissAction(item.id)).toMatchObject({ ok: true, message: "Dismissed." });
      expect((await s.feedItem.getById(item.id))!.state).toBe("dismissed");
      expect(await restoreAction(item.id)).toMatchObject({ ok: true, message: "Restored." });
      expect((await s.feedItem.getById(item.id))!.state).toBe("seen");
      await seedFeedItem(s, source.id);
      expect(await markGroupSeenAction({ sourceId: source.id })).toMatchObject({ ok: true, data: { count: 1 } });
      await seedFeedItem(s, source.id);
      expect(await markAllSeenAction()).toMatchObject({ ok: true, data: { count: 1 } });
      expect(await dismissAction("00000000-0000-4000-8000-000000000000")).toMatchObject({ ok: false });
    } finally {
      await close();
    }
  });

  it("snooze and stop tracking act on the caller's own source", async () => {
    const { s, source, close } = await setup();
    try {
      expect(await snoozeSourceAction(source.id, 7)).toMatchObject({ ok: true });
      expect((await s.feedSource.getById(source.id))!.snoozedUntil).not.toBeNull();
      expect(await snoozeSourceAction(source.id, 3)).toMatchObject({ ok: false });
      expect(await stopTrackingFromFeedAction(source.companyId!)).toMatchObject({ ok: true });
      expect((await s.feedSource.getById(source.id))!.enabled).toBe(false);
    } finally {
      await close();
    }
  });

  it("loadMoreAction reads the query from the search string", async () => {
    const { s, source, close } = await setup();
    try {
      await seedFeedItem(s, source.id, { roleTitle: "Find me" });
      await seedFeedItem(s, source.id, { roleTitle: "Other" });
      const page = await loadMoreAction("q=find");
      expect(page?.groups.flatMap((g) => g.items.map((i) => i.roleTitle))).toEqual(["Find me"]);
    } finally {
      await close();
    }
  });

  it("every action calls requireUser", async () => {
    harness.signedIn = false;
    await expect(addToBoardAction("x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(dismissAction("x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(restoreAction("x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(markGroupSeenAction({ sourceId: "x" })).rejects.toThrow("NEXT_REDIRECT");
    await expect(markAllSeenAction()).rejects.toThrow("NEXT_REDIRECT");
    await expect(snoozeSourceAction("x", 1)).rejects.toThrow("NEXT_REDIRECT");
    await expect(stopTrackingFromFeedAction("x")).rejects.toThrow("NEXT_REDIRECT");
    await expect(loadMoreAction("")).rejects.toThrow("NEXT_REDIRECT");
  });
});
