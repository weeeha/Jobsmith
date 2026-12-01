import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser, seedOneOfEach } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type { StoredScene } from "@/lib/db/scoped/illustration";
const scene = (place: string): StoredScene => ({
  place,
  metaphor: "m",
  scale: "mid",
  palette: ["#000000", "#111111", "#222222"],
  mood: "x",
  outfit: "o",
  props: "p",
});


async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `u-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const ids = await seedOneOfEach(s);
  return { db, close, s, ids };
}

describe("illustration scoped queries", () => {
  it("claimPending returns true then false for the same (job, style)", async () => {
    const { close, s, ids } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      const first = await s.illustration.claimPending(ids.opportunityId, "card", null, t1);
      expect(first.claimed).toBe(true);
      const second = await s.illustration.claimPending(ids.opportunityId, "card", null, new Date("2026-12-01T10:05:00Z"));
      expect(second.claimed).toBe(false);
      expect(second.startedAt.getTime()).toBe(t1.getTime());
      const row = await s.illustration.get(ids.opportunityId, "card");
      expect(row?.status).toBe("pending");
    } finally {
      await close();
    }
  });

  it("settle with a stale startedAt returns false and changes nothing", async () => {
    const { close, s, ids } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      const t2 = new Date("2026-12-01T11:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "card", null, t1);
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      await s.illustration.settle(row.id, t1, { status: "failed", error: "boom" });
      const re = await s.illustration.reclaim(ids.opportunityId, "card", "keep", t2);
      expect(re.claimed).toBe(true);
      expect(re.startedAt.getTime()).toBe(t2.getTime());
      // the older run now tries to settle
      const ok = await s.illustration.settle(row.id, t1, { status: "done", image: new Uint8Array([1, 2, 3]) });
      expect(ok).toBe(false);
      const after = (await s.illustration.get(ids.opportunityId, "card"))!;
      expect(after.status).toBe("pending");
      expect(after.image).toBeNull();
      // the current run settles
      expect(await s.illustration.settle(row.id, t2, { status: "done", image: new Uint8Array([1, 2, 3]), modelId: "m" })).toBe(true);
      const done = (await s.illustration.get(ids.opportunityId, "card"))!;
      expect(done.status).toBe("done");
      expect(Array.from(done.image!)).toEqual([1, 2, 3]);
      // a second settle on a settled row does nothing
      expect(await s.illustration.settle(row.id, t2, { status: "failed" })).toBe(false);
    } finally {
      await close();
    }
  });

  it("reclaim leaves a fresh pending row alone and keeps or replaces the scene", async () => {
    const { close, s, ids } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "comic", scene("a"), t1);
      const same = await s.illustration.reclaim(ids.opportunityId, "comic", "keep", new Date("2026-12-01T10:05:00Z"));
      expect(same.claimed).toBe(false);
      expect(same.startedAt.getTime()).toBe(t1.getTime());
      const row = (await s.illustration.get(ids.opportunityId, "comic"))!;
      await s.illustration.settle(row.id, t1, { status: "failed" });
      await s.illustration.reclaim(ids.opportunityId, "comic", "keep", new Date("2026-12-01T13:00:00Z"));
      expect((await s.illustration.get(ids.opportunityId, "comic"))!.scene).toEqual(scene("a"));
      const row2 = (await s.illustration.get(ids.opportunityId, "comic"))!;
      await s.illustration.settle(row2.id, new Date("2026-12-01T13:00:00Z"), { status: "failed" });
      await s.illustration.reclaim(ids.opportunityId, "comic", scene("b"), new Date("2026-12-01T14:00:00Z"));
      expect((await s.illustration.get(ids.opportunityId, "comic"))!.scene).toEqual(scene("b"));
      expect(await s.illustration.anyScene(ids.opportunityId)).toEqual(scene("b"));
    } finally {
      await close();
    }
  });

  it("setScene and deleteOtherStyles work and respect the started_at guard", async () => {
    const { close, s, ids } = await setup();
    try {
      const t = new Date("2026-12-01T10:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "card", null, t);
      await s.illustration.claimPending(ids.opportunityId, "gpt", null, t);
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      await s.illustration.setScene(row.id, t, scene("x1"));
      expect((await s.illustration.get(ids.opportunityId, "card"))!.scene).toEqual(scene("x1"));
      await s.illustration.setScene(row.id, new Date("2020-01-01"), scene("x2"));
      expect((await s.illustration.get(ids.opportunityId, "card"))!.scene).toEqual(scene("x1"));
      await s.illustration.deleteOtherStyles(ids.opportunityId, "card");
      expect(await s.illustration.get(ids.opportunityId, "gpt")).toBeNull();
      expect(await s.illustration.get(ids.opportunityId, "card")).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("deleting the opportunity removes its illustrations", async () => {
    const { db, close, s, ids } = await setup();
    try {
      await s.illustration.claimPending(ids.opportunityId, "card", null, new Date());
      await db.delete(schema.opportunity).where(eq(schema.opportunity.id, ids.opportunityId));
      expect(await db.select().from(schema.jobIllustration)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("rejects an unknown style or status", async () => {
    const { close, s, ids } = await setup();
    try {
      await expect(
        s.illustration.claimPending(ids.opportunityId, "watercolor" as never, null, new Date()),
      ).rejects.toThrow();
    } finally {
      await close();
    }
  });

  it("runsSince counts a job row and a character row", async () => {
    const { close, s, ids } = await setup();
    try {
      const since = new Date("2026-12-01T00:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "card", null, new Date("2026-12-01T09:00:00Z"));
      await s.illustration.claimPending(ids.opportunityId, "comic", null, new Date("2026-11-30T09:00:00Z"));
      expect(await s.illustration.runsSince(since)).toBe(1);
      await s.illustration.character.claim("card", new Date("2026-12-01T09:30:00Z"));
      expect(await s.illustration.runsSince(since)).toBe(2);
    } finally {
      await close();
    }
  });

  it("character claim, settle guard, reclaim and acceptAll", async () => {
    const { close, s } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      const t2 = new Date("2026-12-01T11:00:00Z");
      expect(await s.illustration.character.get("card")).toBeNull();
      const c1 = await s.illustration.character.claim("card", t1);
      expect(c1.claimed).toBe(true);
      expect((await s.illustration.character.claim("card", t2)).claimed).toBe(false);
      expect(await s.illustration.character.settle("card", t1, { status: "failed" })).toBe(true);
      const r = await s.illustration.character.reclaim("card", t2);
      expect(r.claimed).toBe(true);
      expect(await s.illustration.character.settle("card", t1, { status: "done", image: new Uint8Array([9]) })).toBe(false);
      expect(await s.illustration.character.settle("card", t2, { status: "done", image: new Uint8Array([9]) })).toBe(true);
      const row = (await s.illustration.character.get("card"))!;
      expect(row.status).toBe("done");
      expect(row.accepted).toBe(false);
      await s.illustration.character.acceptAll();
      expect((await s.illustration.character.get("card"))!.accepted).toBe(true);
    } finally {
      await close();
    }
  });

  it("photo put, get, replace, delete and deleteIfOlderThan", async () => {
    const { close, s } = await setup();
    try {
      expect(await s.illustration.photo.get()).toBeNull();
      await s.illustration.photo.put(new Uint8Array([1, 2]));
      await s.illustration.photo.put(new Uint8Array([3, 4]));
      expect(Array.from((await s.illustration.photo.get())!)).toEqual([3, 4]);
      await s.illustration.photo.deleteIfOlderThan(new Date("2000-01-01"));
      expect(await s.illustration.photo.get()).not.toBeNull();
      await s.illustration.photo.deleteIfOlderThan(new Date(Date.now() + 60_000));
      expect(await s.illustration.photo.get()).toBeNull();
      await s.illustration.photo.put(new Uint8Array([5]));
      await s.illustration.photo.delete();
      expect(await s.illustration.photo.get()).toBeNull();
    } finally {
      await close();
    }
  });

  it("every claim counts as a run, so repeated redos of one row move runsSince", async () => {
    const { close, s, ids } = await setup();
    try {
      const day = new Date("2026-12-01T00:00:00Z");
      await s.illustration.character.claim("card", new Date("2026-12-01T09:00:00Z"));
      for (let i = 1; i < 10; i++) {
        const row = (await s.illustration.character.get("card"))!;
        await s.illustration.character.settle("card", row.startedAt, { status: "done", image: new Uint8Array([1]) });
        const claim = await s.illustration.character.reclaim("card", new Date(Date.UTC(2026, 11, 1, 9, i)));
        expect(claim.claimed).toBe(true);
      }
      expect(await s.illustration.runsSince(day)).toBe(10);

      // A job Redraw counts too, a refused claim does not.
      await s.illustration.claimPending(ids.opportunityId, "card", null, new Date("2026-12-01T10:00:00Z"));
      expect(await s.illustration.runsSince(day)).toBe(11);
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      await s.illustration.settle(row.id, row.startedAt, { status: "done", image: new Uint8Array([1]) });
      await s.illustration.reclaim(ids.opportunityId, "card", "keep", new Date("2026-12-01T10:05:00Z"));
      expect(await s.illustration.runsSince(day)).toBe(12);
      const refused = await s.illustration.reclaim(ids.opportunityId, "card", "keep", new Date("2026-12-01T10:06:00Z"));
      expect(refused.claimed).toBe(false);
      expect(await s.illustration.runsSince(day)).toBe(12);
      // A second claimPending that loses to the unique key does not count.
      await s.illustration.claimPending(ids.opportunityId, "card", null, new Date("2026-12-01T10:07:00Z"));
      expect(await s.illustration.runsSince(day)).toBe(12);
    } finally {
      await close();
    }
  });

  it("job reclaim refuses a fresh pending row and takes over a stale one; a late settle writes nothing", async () => {
    const { close, s, ids } = await setup();
    try {
      const t0 = new Date("2026-12-01T10:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "card", null, t0);
      const dead = (await s.illustration.get(ids.opportunityId, "card"))!;
      const fresh = await s.illustration.reclaim(ids.opportunityId, "card", "keep", new Date(t0.getTime() + 5 * 60_000));
      expect(fresh.claimed).toBe(false);
      const stale = await s.illustration.reclaim(ids.opportunityId, "card", "keep", new Date(t0.getTime() + 11 * 60_000));
      expect(stale.claimed).toBe(true);
      expect(await s.illustration.settle(dead.id, dead.startedAt, { status: "done", image: new Uint8Array([7]) })).toBe(false);
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      expect(row.status).toBe("pending");
      expect(row.startedAt.getTime()).toBe(t0.getTime() + 11 * 60_000);
    } finally {
      await close();
    }
  });

  it("character reclaim refuses a fresh pending row and takes over a stale one; a late settle writes nothing", async () => {
    const { close, s } = await setup();
    try {
      const t0 = new Date("2026-12-01T10:00:00Z");
      await s.illustration.character.claim("comic", t0);
      expect((await s.illustration.character.reclaim("comic", new Date(t0.getTime() + 5 * 60_000))).claimed).toBe(false);
      const stale = await s.illustration.character.reclaim("comic", new Date(t0.getTime() + 11 * 60_000));
      expect(stale.claimed).toBe(true);
      expect(await s.illustration.character.settle("comic", t0, { status: "done", image: new Uint8Array([7]) })).toBe(false);
      const row = (await s.illustration.character.get("comic"))!;
      expect(row.status).toBe("pending");
      expect(row.image).toBeNull();
    } finally {
      await close();
    }
  });
  it("a Redraw keeps the old image and a failed run never touches it", async () => {
    const { close, s, ids } = await setup();
    try {
      const t1 = new Date("2026-12-01T10:00:00Z");
      const t2 = new Date("2026-12-01T11:00:00Z");
      await s.illustration.claimPending(ids.opportunityId, "card", null, t1);
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      await s.illustration.settle(row.id, t1, { status: "done", image: new Uint8Array([4, 5, 6]), modelId: "m1" });
      await s.illustration.reclaim(ids.opportunityId, "card", "keep", t2);
      const pending = (await s.illustration.get(ids.opportunityId, "card"))!;
      expect(pending.status).toBe("pending");
      expect(Array.from(pending.image!)).toEqual([4, 5, 6]);
      expect(await s.illustration.settle(row.id, t2, { status: "failed", error: "refused" })).toBe(true);
      const failed = (await s.illustration.get(ids.opportunityId, "card"))!;
      expect(failed.status).toBe("failed");
      expect(failed.error).toBe("refused");
      expect(Array.from(failed.image!)).toEqual([4, 5, 6]);
    } finally {
      await close();
    }
  });

  it("setIllustrationStyle writes the style without moving updatedAt", async () => {
    const { close, s, ids } = await setup();
    try {
      const before = (await s.opportunity.getById(ids.opportunityId))!;
      await new Promise((r) => setTimeout(r, 15));
      await s.opportunity.setIllustrationStyle(ids.opportunityId, "comic");
      const after = (await s.opportunity.getById(ids.opportunityId))!;
      expect(after.illustrationStyle).toBe("comic");
      expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    } finally {
      await close();
    }
  });
});
