import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import { createFakeImageDriver, fakeImageCalls } from "@/lib/illustrate/drivers/fake";
import type { IllustrateDeps } from "@/lib/illustrate/deps";
import {
  PHOTO_MAX_BYTES,
  acceptCharacters,
  drawCharacterSafely,
  expireCharacterPhoto,
  redoCharacter,
  removeCharacter,
  startCharacter,
} from "@/lib/illustrate/character";
import { illustrateOpportunity, queueIllustration } from "@/lib/illustrate/run";
import { CHARACTER_FAMILIES } from "@/lib/illustrate/values";
import { createOpportunity } from "@/lib/pipeline/create";
import { createTestUser, makeTestDb } from "../helpers/db";

const NOW = new Date("2026-12-01T15:00:00.000Z");
const FACE = new Uint8Array(readFileSync(path.join(process.cwd(), "tests/fixtures/illustrate/face.png")));

function makeDeps(overrides: Partial<IllustrateDeps> = {}): IllustrateDeps {
  return { ai: createFakeDriver(), image: createFakeImageDriver(), dailyCap: 20, now: () => NOW, ...overrides };
}

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "owner@example.com");
  return { db, close, s: scoped(db, user.id) };
}

async function drawAll(s: ReturnType<typeof scoped>, deps: IllustrateDeps) {
  for (const family of CHARACTER_FAMILIES) await drawCharacterSafely(s, family, deps);
}

afterEach(() => {
  fakeImageCalls.length = 0;
  vi.restoreAllMocks();
});

describe("startCharacter", () => {
  it("stores the photo and four pending rows", async () => {
    const { s, close } = await setup();
    try {
      const result = await startCharacter(s, FACE, makeDeps());
      expect(result.ok).toBe(true);
      for (const family of CHARACTER_FAMILIES) {
        const row = await s.illustration.character.get(family);
        expect(row?.status).toBe("pending");
        expect(row?.accepted).toBe(false);
      }
      const photo = await s.illustration.photo.get();
      expect(photo).not.toBeNull();
      // Stored as webp, which is what the photo route serves.
      expect(Buffer.from(photo!).subarray(8, 12).toString("ascii")).toBe("WEBP");
    } finally {
      await close();
    }
  });

  it("accepts a jpeg", async () => {
    const { s, close } = await setup();
    try {
      const jpeg = new Uint8Array(await sharp(FACE).jpeg().toBuffer());
      expect((await startCharacter(s, jpeg, makeDeps())).ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("refuses a photo over 4 MB, a non-image and a missing driver, storing nothing", async () => {
    const { s, close } = await setup();
    try {
      const big = new Uint8Array(PHOTO_MAX_BYTES + 1);
      big.set(FACE.subarray(0, 8));
      const tooLarge = await startCharacter(s, big, makeDeps());
      expect(tooLarge).toMatchObject({ ok: false, code: "too_large" });

      const text = new TextEncoder().encode("not an image at all");
      expect(await startCharacter(s, text, makeDeps())).toMatchObject({ ok: false, code: "not_image" });
      // Right magic bytes, broken body.
      const broken = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
      expect(await startCharacter(s, broken, makeDeps())).toMatchObject({ ok: false, code: "not_image" });

      expect(await startCharacter(s, FACE, makeDeps({ image: null }))).toMatchObject({ ok: false, code: "off" });

      expect(await s.illustration.photo.get()).toBeNull();
      expect(await s.illustration.character.get("card")).toBeNull();
    } finally {
      await close();
    }
  });

  it("needs four free runs under the daily cap and stores nothing when capped", async () => {
    const { s, close } = await setup();
    try {
      expect(await startCharacter(s, FACE, makeDeps({ dailyCap: 3 }))).toMatchObject({ ok: false, code: "capped" });
      expect(await s.illustration.photo.get()).toBeNull();
      expect((await startCharacter(s, FACE, makeDeps({ dailyCap: 4 }))).ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("does not claim families that are already pending", async () => {
    const { s, close } = await setup();
    try {
      const first = await startCharacter(s, FACE, makeDeps());
      const second = await startCharacter(s, FACE, makeDeps());
      expect(first.ok && first.data).toHaveLength(4);
      expect(second.ok && second.data).toHaveLength(0);
    } finally {
      await close();
    }
  });
});

describe("drawCharacterSafely", () => {
  it("draws each family from the photo as the only reference, and all four become done", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      for (const family of CHARACTER_FAMILIES) {
        const row = await s.illustration.character.get(family);
        expect(row?.status).toBe("done");
        expect(Buffer.from(row!.image!).subarray(8, 12).toString("ascii")).toBe("WEBP");
      }
      expect(fakeImageCalls).toHaveLength(4);
      for (const call of fakeImageCalls) {
        expect(call.refs).toHaveLength(1);
        expect(call.timeoutMs).toBe(300_000);
        expect(call.prompt).toContain("Character design sheet");
      }
    } finally {
      await close();
    }
  });

  it("settles failed, never leaves pending, and never throws when the driver throws", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps({
        image: {
          name: "fake",
          generate: async () => {
            throw new Error("boom with a secret prompt");
          },
        },
      });
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      await startCharacter(s, FACE, deps);
      await expect(drawCharacterSafely(s, "card", deps)).resolves.toBeUndefined();
      expect((await s.illustration.character.get("card"))?.status).toBe("failed");
      expect(JSON.stringify(error.mock.calls)).not.toContain("secret");
    } finally {
      await close();
    }
  });

  it("settles failed when the image service refuses", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps({
        image: { name: "fake", generate: async () => ({ ok: false, code: "image_refused", message: "no" }) },
      });
      await startCharacter(s, FACE, deps);
      await drawCharacterSafely(s, "comic", deps);
      expect((await s.illustration.character.get("comic"))?.status).toBe("failed");
    } finally {
      await close();
    }
  });

  it("settles failed when the photo is gone", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await s.illustration.photo.delete();
      await drawCharacterSafely(s, "gpt", deps);
      expect((await s.illustration.character.get("gpt"))?.status).toBe("failed");
      expect(fakeImageCalls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("a late run does not overwrite a newer redo", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      // The slow run captures its claim, then a redo claims the row anew.
      let release!: () => void;
      let entered!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const inside = new Promise<void>((resolve) => (entered = resolve));
      const slow = makeDeps({
        image: {
          name: "fake",
          generate: async (req) => {
            entered();
            await gate;
            return createFakeImageDriver().generate(req);
          },
        },
      });
      const first = drawCharacterSafely(s, "card", slow);
      await inside;
      await s.illustration.character.settle("card", (await s.illustration.character.get("card"))!.startedAt, {
        status: "failed",
      });
      const later = new Date(NOW.getTime() + 1000);
      expect((await s.illustration.character.reclaim("card", later)).claimed).toBe(true);
      release();
      await first;
      const row = await s.illustration.character.get("card");
      expect(row?.status).toBe("pending");
      expect(row?.startedAt.getTime()).toBe(later.getTime());
    } finally {
      await close();
    }
  });
});

describe("acceptCharacters", () => {
  it("is refused while one family is pending, and keeps the photo", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      for (const family of ["card", "comic", "surreal"] as const) await drawCharacterSafely(s, family, deps);
      expect(await acceptCharacters(s)).toMatchObject({ ok: false, code: "not_ready" });
      expect(await s.illustration.photo.get()).not.toBeNull();
      expect((await s.illustration.character.get("card"))?.accepted).toBe(false);
    } finally {
      await close();
    }
  });

  it("sets accepted on all four and deletes the photo", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      expect((await acceptCharacters(s)).ok).toBe(true);
      expect(await s.illustration.photo.get()).toBeNull();
      for (const family of CHARACTER_FAMILIES) {
        expect((await s.illustration.character.get(family))?.accepted).toBe(true);
      }
    } finally {
      await close();
    }
  });
});

describe("redoCharacter", () => {
  it("redraws one family while the photo exists", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      const result = await redoCharacter(s, "comic", deps);
      expect(result).toEqual({ ok: true, data: { started: true } });
      expect((await s.illustration.character.get("comic"))?.status).toBe("pending");
      await drawCharacterSafely(s, "comic", deps);
      expect((await s.illustration.character.get("comic"))?.status).toBe("done");
    } finally {
      await close();
    }
  });

  it("returns an error after accept, because the photo is gone", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      await acceptCharacters(s);
      expect(await redoCharacter(s, "card", deps)).toMatchObject({ ok: false, code: "no_photo" });
      expect((await s.illustration.character.get("card"))?.status).toBe("done");
    } finally {
      await close();
    }
  });

  it("does not start a second run for a family that is pending, and respects the cap", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      expect(await redoCharacter(s, "card", deps)).toEqual({ ok: true, data: { started: false } });
      await drawAll(s, deps);
      expect(await redoCharacter(s, "card", makeDeps({ dailyCap: 4 }))).toMatchObject({ ok: false, code: "capped" });
      expect((await s.illustration.character.get("card"))?.status).toBe("done");
    } finally {
      await close();
    }
  });
});

describe("expireCharacterPhoto", () => {
  it("deletes a photo older than 7 days and keeps a younger one", async () => {
    const { s, close } = await setup();
    try {
      await startCharacter(s, FACE, makeDeps());
      const day = 24 * 60 * 60 * 1000;
      await expireCharacterPhoto(s, new Date(Date.now() + 6 * day));
      expect(await s.illustration.photo.get()).not.toBeNull();
      await expireCharacterPhoto(s, new Date(Date.now() + 8 * day));
      expect(await s.illustration.photo.get()).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("removeCharacter", () => {
  it("deletes the sheets and the photo", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      await acceptCharacters(s);
      await removeCharacter(s);
      for (const family of CHARACTER_FAMILIES) expect(await s.illustration.character.get(family)).toBeNull();
      expect(await s.illustration.photo.get()).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("scenes after accept", () => {
  it("pass the family sheet as the only reference, and the photo bytes never appear", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      const created = await createOpportunity(s, {
        companyName: "Northwind Traders",
        roleTitle: "Product Designer",
        postingText: "We build internal tools.",
      });
      if (!created.ok) throw new Error(created.message);
      await startCharacter(s, FACE, deps);
      const photo = Buffer.from((await s.illustration.photo.get())!);
      await drawAll(s, deps);
      await acceptCharacters(s);
      fakeImageCalls.length = 0;

      expect(await queueIllustration(s, created.data.id, "comic", deps)).toBe("queued");
      await illustrateOpportunity(s, created.data.id, "comic", deps);
      expect(fakeImageCalls).toHaveLength(1);
      const sheet = Buffer.from((await s.illustration.character.get("comic"))!.image!);
      expect(fakeImageCalls[0].refs).toHaveLength(1);
      expect(Buffer.from(fakeImageCalls[0].refs[0]).equals(sheet)).toBe(true);
      for (const call of fakeImageCalls) {
        for (const ref of call.refs) expect(Buffer.from(ref).equals(photo)).toBe(false);
      }
    } finally {
      await close();
    }
  });
});

describe("fix round 1", () => {
  it("the photo limit is 4 MB", () => {
    expect(PHOTO_MAX_BYTES).toBe(4 * 1024 * 1024);
  });

  it("repeated redos of one family hit the daily cap", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps({ dailyCap: 10 });
      await startCharacter(s, FACE, deps);
      for (let i = 0; i < 6; i++) {
        await drawCharacterSafely(s, "card", deps);
        expect(await redoCharacter(s, "card", deps)).toEqual({ ok: true, data: { started: true } });
      }
      expect(await s.illustration.runsSince(new Date(NOW.getTime() - 3600_000))).toBe(10);
      await drawCharacterSafely(s, "card", deps);
      expect(await redoCharacter(s, "card", deps)).toMatchObject({ ok: false, code: "capped" });
    } finally {
      await close();
    }
  });

  it("redo takes over a pending sheet whose run died more than 10 minutes ago", async () => {
    const { s, close } = await setup();
    try {
      await startCharacter(s, FACE, makeDeps());
      const later = makeDeps({ now: () => new Date(NOW.getTime() + 11 * 60_000) });
      expect(await redoCharacter(s, "card", later)).toEqual({ ok: true, data: { started: true } });
    } finally {
      await close();
    }
  });

  it("start after accept returns exists and leaves the accepted sheets byte for byte", async () => {
    const { s, close } = await setup();
    try {
      const deps = makeDeps();
      await startCharacter(s, FACE, deps);
      await drawAll(s, deps);
      await acceptCharacters(s);
      const before = await Promise.all(CHARACTER_FAMILIES.map((f) => s.illustration.character.get(f)));
      expect(await startCharacter(s, FACE, deps)).toMatchObject({ ok: false, code: "exists" });
      const after = await Promise.all(CHARACTER_FAMILIES.map((f) => s.illustration.character.get(f)));
      for (const [i, row] of after.entries()) {
        expect(row?.accepted).toBe(true);
        expect(row?.status).toBe("done");
        expect(Buffer.from(row!.image!).equals(Buffer.from(before[i]!.image!))).toBe(true);
      }
      expect(await s.illustration.photo.get()).toBeNull();
    } finally {
      await close();
    }
  });
});
