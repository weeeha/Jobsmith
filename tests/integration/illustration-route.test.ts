import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser, seedOneOfEach } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { handleJobIllustration, handleCharacterImage } from "@/lib/illustrate/image-route";

const BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 1, 2, 3, 254, 255]);
// RIFF, 4 size bytes, WEBP, then payload.
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);

async function setup() {
  const { db, close } = await makeTestDb();
  const owner = await createTestUser(db, `o-${Math.random().toString(36).slice(2)}@example.com`);
  const other = await createTestUser(db, `x-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, owner.id);
  const ids = await seedOneOfEach(s);
  const opp = (await s.opportunity.getById(ids.opportunityId))!;
  return { db, close, s, owner, other, ids, slug: opp.slug };
}

const jobUrl = (slug: string, q = "style=card") => new URL(`http://t.local/jobs/${slug}/illustration?${q}`);
const charUrl = (q: string) => new URL(`http://t.local/settings/character/image?${q}`);

async function seedDone(s: ReturnType<typeof scoped>, oppId: string) {
  const now = new Date("2026-12-01T10:00:00Z");
  await s.illustration.claimPending(oppId, "card", null, now);
  const row = (await s.illustration.get(oppId, "card"))!;
  await s.illustration.settle(row.id, now, { status: "done", image: BYTES });
}

describe("job illustration route", () => {
  it("signed out is 401", async () => {
    const { close, slug } = await setup();
    try {
      const res = await handleJobIllustration({ s: null }, slug, jobUrl(slug));
      expect(res.status).toBe(401);
    } finally { await close(); }
  });

  it("another user's job is 404", async () => {
    const { db, close, s, ids, slug, other } = await setup();
    try {
      await seedDone(s, ids.opportunityId);
      const res = await handleJobIllustration({ s: scoped(db, other.id) }, slug, jobUrl(slug));
      expect(res.status).toBe(404);
    } finally { await close(); }
  });

  it("missing row, pending row and unknown style are 404", async () => {
    const { db, close, s, owner, ids, slug } = await setup();
    try {
      const deps = { s: scoped(db, owner.id) };
      expect((await handleJobIllustration(deps, slug, jobUrl(slug))).status).toBe(404);
      await s.illustration.claimPending(ids.opportunityId, "card", null, new Date());
      expect((await handleJobIllustration(deps, slug, jobUrl(slug))).status).toBe(404);
      expect((await handleJobIllustration(deps, slug, jobUrl(slug, "style=nope"))).status).toBe(404);
      expect((await handleJobIllustration(deps, slug, jobUrl(slug, ""))).status).toBe(404);
    } finally { await close(); }
  });

  it("done row is 200 image/webp with the stored bytes and private immutable cache", async () => {
    const { db, close, s, owner, ids, slug } = await setup();
    try {
      await seedDone(s, ids.opportunityId);
      const res = await handleJobIllustration({ s: scoped(db, owner.id) }, slug, jobUrl(slug, "style=card&v=123"));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
    } finally { await close(); }
  });
});

describe("job illustration route keeps the last image", () => {
  it("serves the stored image while a redraw is pending or after it failed", async () => {
    const { db, close, s, owner, ids, slug } = await setup();
    try {
      await seedDone(s, ids.opportunityId);
      await s.illustration.reclaim(ids.opportunityId, "card", "keep", new Date("2026-12-01T11:00:00Z"));
      const deps = { s: scoped(db, owner.id) };
      const pending = await handleJobIllustration(deps, slug, jobUrl(slug));
      expect(pending.status).toBe(200);
      expect(Buffer.from(await pending.arrayBuffer())).toEqual(Buffer.from(BYTES));
      const row = (await s.illustration.get(ids.opportunityId, "card"))!;
      await s.illustration.settle(row.id, row.startedAt, { status: "failed", error: "refused" });
      expect((await handleJobIllustration(deps, slug, jobUrl(slug))).status).toBe(200);
    } finally { await close(); }
  });
});

describe("character image route", () => {
  it("signed out is 401, bad family is 404, missing is 404", async () => {
    const { db, close, owner } = await setup();
    try {
      expect((await handleCharacterImage({ s: null }, charUrl("family=card"))).status).toBe(401);
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=zzz"))).status).toBe(404);
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card"))).status).toBe(404);
    } finally { await close(); }
  });

  it("pending sheet is 404, done sheet is 200 with bytes, other user gets 404", async () => {
    const { db, close, s, owner, other } = await setup();
    try {
      const now = new Date("2026-12-01T10:00:00Z");
      await s.illustration.character.claim("card", now);
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card"))).status).toBe(404);
      await s.illustration.character.settle("card", now, { status: "done", image: BYTES });
      const res = await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card"));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
      expect((await handleCharacterImage({ s: scoped(db, other.id) }, charUrl("family=card"))).status).toBe(404);
    } finally { await close(); }
  });

  it("photo=1 serves the owner's pending photo only", async () => {
    const { db, close, s, owner, other } = await setup();
    try {
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card&photo=1"))).status).toBe(404);
      await s.illustration.photo.put(WEBP);
      const res = await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card&photo=1"));
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(WEBP);
      expect((await handleCharacterImage({ s: scoped(db, other.id) }, charUrl("family=card&photo=1"))).status).toBe(404);
    } finally { await close(); }
  });

  it("a stored photo that is not webp is 404", async () => {
    const { db, close, s, owner } = await setup();
    try {
      await s.illustration.photo.put(PNG);
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("family=card&photo=1"))).status).toBe(404);
      await s.illustration.photo.put(BYTES);
      expect((await handleCharacterImage({ s: scoped(db, owner.id) }, charUrl("photo=1"))).status).toBe(404);
    } finally { await close(); }
  });
});
