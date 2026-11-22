import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { clearExpiredDrafts, createDraft, discardDraft, getDraft } from "@/lib/onboarding/draft";
import { plainDraft } from "@/lib/onboarding/extract-resume";
import { clearExpiredResumeDrafts } from "@/lib/jobs/steps";

const HOUR = 3_600_000;
const t0 = new Date("2026-11-22T10:00:00Z");
const meta = { modelId: null, inputTokens: null, outputTokens: null, ms: 5, resumeHash: "h" };
const draft = plainDraft("Riley Example resume text", "ai_off");

describe("resume drafts", () => {
  it("returns the draft for 23 hours and null from 24", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a@example.com")).id);
      const id = await createDraft(a, draft, meta, t0);
      expect(await getDraft(a, id, new Date(t0.getTime() + 23 * HOUR))).toEqual(draft);
      expect(await getDraft(a, id, new Date(t0.getTime() + 24 * HOUR))).toBeNull();
    } finally {
      await close();
    }
  });

  it("stores the draft as a finished extract_resume row", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a2@example.com")).id);
      const id = await createDraft(a, draft, { ...meta, modelId: "fake-extractor" }, t0);
      const row = await a.generation.getById(id);
      expect(row).toMatchObject({ task: "extract_resume", status: "done", modelId: "fake-extractor", inputHash: "h" });
    } finally {
      await close();
    }
  });

  it("clearExpiredDrafts removes the output of old drafts and returns the count", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a3@example.com")).id);
      const old = await createDraft(a, draft, meta, t0);
      const later = new Date(t0.getTime() + 30 * HOUR);
      expect(await clearExpiredDrafts(a, later)).toBe(1);
      expect((await a.generation.getById(old))?.output).toBeNull();
      expect(await clearExpiredDrafts(a, later)).toBe(0);
    } finally {
      await close();
    }
  });

  it("discardDraft clears the output once", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a4@example.com")).id);
      const id = await createDraft(a, draft, meta, t0);
      expect(await discardDraft(a, id)).toBe(true);
      expect(await getDraft(a, id, t0)).toBeNull();
    } finally {
      await close();
    }
  });

  it("user B cannot read, discard or expire A's draft", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a5@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "b5@example.com")).id);
      const id = await createDraft(a, draft, meta, t0);
      expect(await getDraft(b, id, t0)).toBeNull();
      expect(await discardDraft(b, id)).toBe(false);
      expect(await clearExpiredDrafts(b, new Date(t0.getTime() + 48 * HOUR))).toBe(0);
      expect(await getDraft(a, id, t0)).toEqual(draft);
    } finally {
      await close();
    }
  });

  it("the tick step clears every account's old drafts and leaves fresh ones", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "a6@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "b6@example.com")).id);
      const oldA = await createDraft(a, draft, meta, t0);
      const freshB = await createDraft(b, draft, meta, new Date(t0.getTime() + 20 * HOUR));
      const now = new Date(t0.getTime() + 25 * HOUR);
      expect(await clearExpiredResumeDrafts(db, { deletion: {} as never }, now)).toBe(1);
      expect((await a.generation.getById(oldA))?.output).toBeNull();
      expect(await getDraft(b, freshB, now)).toEqual(draft);
    } finally {
      await close();
    }
  });
});
