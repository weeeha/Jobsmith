import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { scoped, type Scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import type { StoredScene } from "@/lib/db/scoped/illustration";
import { createFakeDriver } from "@/lib/ai/fake";
import { createFakeImageDriver, fakeImageCalls } from "@/lib/illustrate/drivers/fake";
import type { IllustrateDeps } from "@/lib/illustrate/deps";
import { illustrateOpportunity, illustrateSafely, queueIllustration } from "@/lib/illustrate/run";
import { createOpportunity } from "@/lib/pipeline/create";
import { createTestUser, makeTestDb } from "../helpers/db";

const NOW = new Date("2026-12-01T15:00:00.000Z");

function makeDeps(overrides: Partial<IllustrateDeps> = {}) {
  const ai = createFakeDriver();
  const deps: IllustrateDeps = { ai, image: createFakeImageDriver(), dailyCap: 20, now: () => NOW, ...overrides };
  return { deps, ai };
}

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "owner@example.com");
  const s = scoped(db, user.id);
  const created = await createOpportunity(s, {
    companyName: "Northwind Traders",
    roleTitle: "Product Designer",
    postingText: "We build internal tools.",
  });
  if (!created.ok) throw new Error(created.message);
  return { db, close, s, id: created.data.id };
}

const refuseScene: StoredScene = {
  place: "REFUSE harbour",
  metaphor: "m",
  scale: "mid",
  palette: ["#000000", "#111111", "#222222"],
  mood: "x",
  outfit: "o",
  props: "p",
};

afterEach(() => {
  fakeImageCalls.length = 0;
  vi.restoreAllMocks();
});

describe("queueIllustration and illustrateOpportunity", () => {
  it("queue then run gives done with webp bytes and a stored scene", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      expect(await queueIllustration(s, id, "card", deps)).toBe("queued");
      const pending = await s.illustration.get(id, "card");
      expect(pending?.status).toBe("pending");
      const result = await illustrateOpportunity(s, id, "card", deps);
      expect(result).toEqual({ ok: true, data: "done" });
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("done");
      expect(row?.modelId).toBe("fake-image");
      expect(row?.scene).not.toBeNull();
      const bytes = Buffer.from(row!.image!);
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(fakeImageCalls.at(-1)?.timeoutMs).toBe(300_000);
      expect(fakeImageCalls.at(-1)?.refs).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("answers exists for a second queue of the same job and style", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      expect(await queueIllustration(s, id, "card", deps)).toBe("queued");
      expect(await queueIllustration(s, id, "card", deps)).toBe("exists");
    } finally {
      await close();
    }
  });

  it("is off when the text or image driver is missing", async () => {
    const { s, id, close } = await setup();
    try {
      expect(await queueIllustration(s, id, "card", makeDeps({ ai: null }).deps)).toBe("off");
      expect(await queueIllustration(s, id, "card", makeDeps({ image: null }).deps)).toBe("off");
      expect(await s.illustration.get(id, "card")).toBeNull();
    } finally {
      await close();
    }
  });

  it("answers not_found when the job does not exist", async () => {
    const { s, close } = await setup();
    try {
      expect(await queueIllustration(s, "00000000-0000-4000-8000-000000000000", "card", makeDeps().deps)).toBe("not_found");
    } finally {
      await close();
    }
  });

  it("reuses the stored scene for a second style", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps, ai } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      await illustrateOpportunity(s, id, "card", deps);
      await queueIllustration(s, id, "comic", deps);
      const second = await illustrateOpportunity(s, id, "comic", deps);
      expect(second).toEqual({ ok: true, data: "done" });
      expect(ai.calls.filter((c) => c.task === "describe_scene")).toHaveLength(1);
      const a = await s.illustration.get(id, "card");
      const b = await s.illustration.get(id, "comic");
      expect(b?.scene).toEqual(a?.scene);
    } finally {
      await close();
    }
  });

  it("uses a scene another style wrote while this run waited, so one job keeps one scene", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps, ai } = makeDeps();
      expect(await queueIllustration(s, id, "card", deps)).toBe("queued");
      // Another style finishes its own scene between the queue and this run.
      await s.illustration.insertDone(id, "comic", { ...refuseScene, place: "Quiet harbour" }, new Uint8Array([1]), "x", NOW);
      expect(await illustrateOpportunity(s, id, "card", deps)).toEqual({ ok: true, data: "done" });
      expect(ai.calls.filter((c) => c.task === "describe_scene")).toHaveLength(0);
      const row = await s.illustration.get(id, "card");
      expect((row?.scene as StoredScene).place).toBe("Quiet harbour");
    } finally {
      await close();
    }
  });

  it("settles failed with image_refused and leaves another style's done row alone", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      await illustrateOpportunity(s, id, "card", deps);
      const done = await s.illustration.get(id, "card");
      await s.illustration.claimPending(id, "comic", refuseScene, NOW);
      const result = await illustrateOpportunity(s, id, "comic", deps);
      expect(result).toEqual({ ok: true, data: "failed" });
      const refused = await s.illustration.get(id, "comic");
      expect(refused?.status).toBe("failed");
      expect(refused?.error).toBe("image_refused");
      expect(refused?.image).toBeNull();
      const after = await s.illustration.get(id, "card");
      expect(after?.status).toBe("done");
      expect(Buffer.from(after!.image!).equals(Buffer.from(done!.image!))).toBe(true);
    } finally {
      await close();
    }
  });

  it("settles failed with the AI code when the scene cannot be described", async () => {
    const { s, id, close } = await setup();
    try {
      const ai = createFakeDriver({ describe_scene: () => ({ error: "ai_timeout" }) });
      const { deps } = makeDeps({ ai });
      await queueIllustration(s, id, "card", deps);
      expect(await illustrateOpportunity(s, id, "card", deps)).toEqual({ ok: true, data: "failed" });
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("failed");
      expect(row?.error).toBe("ai_timeout");
      expect(fakeImageCalls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("passes only the accepted character sheet as a reference", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      const sheet = new Uint8Array([1, 2, 3, 4]);
      const claim = await s.illustration.character.claim("card", NOW);
      await s.illustration.character.settle("card", claim.startedAt, { status: "done", image: sheet });
      // Done but not accepted: no reference.
      await queueIllustration(s, id, "card", deps);
      await illustrateOpportunity(s, id, "card", deps);
      expect(fakeImageCalls.at(-1)?.refs).toHaveLength(0);
      await s.illustration.character.acceptAll();
      await s.illustration.reclaim(id, "card", "keep", new Date(NOW.getTime() + 1000));
      await illustrateOpportunity(s, id, "card", deps);
      const refs = fakeImageCalls.at(-1)?.refs ?? [];
      expect(refs).toHaveLength(1);
      expect(Array.from(refs[0])).toEqual([1, 2, 3, 4]);
    } finally {
      await close();
    }
  });

  it("counts the daily cap from the start of the UTC day", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps({ dailyCap: 1 });
      expect(await queueIllustration(s, id, "card", deps)).toBe("queued");
      expect(await queueIllustration(s, id, "comic", deps)).toBe("capped");
      expect(await s.illustration.get(id, "comic")).toBeNull();
      // A run from before today's UTC midnight does not count.
      const tomorrow = makeDeps({ dailyCap: 1, now: () => new Date("2026-12-02T00:00:01.000Z") }).deps;
      expect(await queueIllustration(s, id, "comic", tomorrow)).toBe("queued");
    } finally {
      await close();
    }
  });

  it("returns not_found and leaves no row when the job is deleted between queue and run", async () => {
    const { db, s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      await db.delete(schema.opportunity).where(eq(schema.opportunity.id, id));
      const result = await illustrateOpportunity(s, id, "card", deps);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("not_found");
      expect(await s.illustration.get(id, "card")).toBeNull();
      expect(fakeImageCalls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("settles failed with job_closed and draws nothing when the job closes after queueing", async () => {
    const { db, s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      await closeJob(db, id);
      await illustrateOpportunity(s, id, "card", deps);
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("failed");
      expect(row?.error).toBe("job_closed");
      expect(row?.image).toBeNull();
      expect(fakeImageCalls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("answers not_found and creates no row when queueing a closed job", async () => {
    const { db, s, id, close } = await setup();
    try {
      await closeJob(db, id);
      expect(await queueIllustration(s, id, "card", makeDeps().deps)).toBe("not_found");
      expect(await s.illustration.get(id, "card")).toBeNull();
    } finally {
      await close();
    }
  });

  it("writes nothing when a newer reclaim replaced startedAt, and the newer result stays", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      await illustrateOpportunity(s, id, "card", deps);
      // Slow run A starts from this row; meanwhile a newer run B reclaims and finishes.
      const newerAt = new Date(NOW.getTime() + 60_000);
      const slowImage = createFakeImageDriver();
      let release!: () => void;
      let entered!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const reached = new Promise<void>((r) => (entered = r));
      const slow = {
        ...slowImage,
        async generate(req: Parameters<typeof slowImage.generate>[0]) {
          entered();
          await gate;
          return slowImage.generate(req);
        },
      };
      await s.illustration.reclaim(id, "card", "keep", NOW);
      const runA = illustrateOpportunity(s, id, "card", { ...deps, image: slow });
      // A is inside the image call; B now replaces the claim.
      await reached;
      await s.illustration.settle((await s.illustration.get(id, "card"))!.id, NOW, { status: "failed", error: "x" });
      await s.illustration.reclaim(id, "card", "keep", newerAt);
      const rowB = (await s.illustration.get(id, "card"))!;
      await s.illustration.settle(rowB.id, newerAt, { status: "done", image: new Uint8Array([9, 9]), modelId: "newer" });
      release();
      await runA;
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("done");
      expect(row?.modelId).toBe("newer");
      expect(Array.from(row!.image!)).toEqual([9, 9]);
    } finally {
      await close();
    }
  });
});

describe("illustrateSafely", () => {
  it("does not touch a newer run's row when this run throws late", async () => {
    const { s, id, close } = await setup();
    try {
      const { deps } = makeDeps();
      await queueIllustration(s, id, "card", deps);
      const rowA = (await s.illustration.get(id, "card"))!;
      let release!: () => void;
      let entered!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const reached = new Promise<void>((r) => (entered = r));
      const throwing = {
        name: "fake" as const,
        generate: async () => {
          entered();
          await gate;
          throw new TypeError("late");
        },
      };
      vi.spyOn(console, "error").mockImplementation(() => {});
      const runA = illustrateSafely(s, id, "card", { ...deps, image: throwing });
      await reached;
      // Run B takes over the row while A is still inside the image call.
      await s.illustration.settle(rowA.id, rowA.startedAt, { status: "failed", error: "x" });
      const newerAt = new Date(NOW.getTime() + 60_000);
      await s.illustration.reclaim(id, "card", "keep", newerAt);
      release();
      await runA;
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("pending");
      expect(row?.startedAt.getTime()).toBe(newerAt.getTime());
      expect(row?.error).toBeNull();
    } finally {
      await close();
    }
  });

  it("never throws and settles the row failed when the image driver throws", async () => {
    const { s, id, close } = await setup();
    try {
      const boom = { name: "fake" as const, generate: async () => { throw new TypeError("secret detail"); } };
      const { deps } = makeDeps({ image: boom });
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      await queueIllustration(s, id, "card", deps);
      await expect(illustrateSafely(s, id, "card", deps)).resolves.toBeUndefined();
      const row = await s.illustration.get(id, "card");
      expect(row?.status).toBe("failed");
      expect(row?.error).toBe("run_error");
      expect(JSON.stringify(error.mock.calls)).toContain("TypeError");
      expect(JSON.stringify(error.mock.calls)).not.toContain("secret detail");
    } finally {
      await close();
    }
  });
});

async function closeJob(db: Db, id: string) {
  await db
    .update(schema.opportunity)
    .set({ status: "closed", closedAt: new Date(), closedReason: "rejected" } as never)
    .where(eq(schema.opportunity.id, id));
}
