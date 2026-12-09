import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { scoped, type SpeakItemFields } from "@/lib/db/scoped";
import { kindInfo, parseKind } from "@/lib/artifacts/kinds";
import { getPrepSettings, isSpeakOn, prepSettingsInputSchema, savePrepSettings, setSpeakOn } from "@/lib/prep/settings";
import { createTestUser, makeTestDb, seedOneOfEach } from "../helpers/db";

function item(opportunityId: string, artifactId: string, position: number, text: string): SpeakItemFields {
  return {
    opportunityId,
    artifactId,
    artifactKey: "speaking-sheet",
    artifactVersion: 1,
    kind: "word",
    groupName: null,
    position,
    text,
    detail: text.toUpperCase(),
    note: null,
    itemKey: `word:${String(position).padStart(16, "0")}`,
  };
}

const voices = prepSettingsInputSchema.parse({
  voices: { interviewer: null, candidate: null },
  speed: 1,
  gapFactor: 1,
  browserVoices: { interviewer: null, candidate: null },
});

describe("speaking sheet kind", () => {
  it("speaking_sheet is a prep kind", () => {
    expect(parseKind("speaking_sheet")).toBe("speaking_sheet");
    expect(kindInfo("speaking_sheet")).toMatchObject({ tab: "prep", label: "Speaking sheet", sendable: false });
  });
});

describe("speak scoped queries", () => {
  it("replaceForArtifactKey swaps one document's items", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "speak-a@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      expect(await s.speakItem.replaceForArtifactKey(ids.opportunityId, "speaking-sheet", [
        item(ids.opportunityId, ids.artifactId, 0, "hierarchy"),
        item(ids.opportunityId, ids.artifactId, 1, "suite"),
      ])).toBe(2);
      expect(await s.speakItem.replaceForArtifactKey(ids.opportunityId, "speaking-sheet", [
        item(ids.opportunityId, ids.artifactId, 0, "colleague"),
      ])).toBe(1);
      const rows = await s.speakItem.listAll();
      expect(rows.map((r) => r.text)).toEqual(["colleague"]);
      expect(rows[0]).toMatchObject({ slug: expect.any(String), roleTitle: expect.any(String), companyName: expect.any(String), title: "CV" });
    } finally {
      await close();
    }
  });

  it("deleting the job removes its items", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "speak-b@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      await s.speakItem.replaceForArtifactKey(ids.opportunityId, "speaking-sheet", [item(ids.opportunityId, ids.artifactId, 0, "suite")]);
      await db.delete(schema.opportunity).where(eq(schema.opportunity.id, ids.opportunityId));
      expect(await s.speakItem.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("a check is unique per key and unchecking deletes it", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "speak-c@example.com");
      const s = scoped(db, u.id);
      const at = new Date("2026-12-01T10:00:00Z");
      await s.speakCheck.set("word:0123456789abcdef", true, at);
      await s.speakCheck.set("word:0123456789abcdef", true, at);
      expect([...(await s.speakCheck.listKeys())]).toEqual(["word:0123456789abcdef"]);
      await s.speakCheck.set("word:0123456789abcdef", false, at);
      expect((await s.speakCheck.listKeys()).size).toBe(0);
    } finally {
      await close();
    }
  });

  it("another user's checks are not listed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "speak-d1@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "speak-d2@example.com")).id);
      await a.speakCheck.set("fix:0123456789abcdef", true, new Date());
      expect((await b.speakCheck.listKeys()).size).toBe(0);
      expect(await b.speakCheck.listForExport()).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe("the speak switch", () => {
  it("a stored document without speakOn reads as off", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "speak-e@example.com")).id);
      expect(await isSpeakOn(s)).toBe(false);
      await savePrepSettings(s, voices);
      expect(await isSpeakOn(s)).toBe(false);
    } finally {
      await close();
    }
  });

  it("savePrepSettings keeps speakOn", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "speak-f@example.com")).id);
      await setSpeakOn(s, true);
      await savePrepSettings(s, { ...voices, speed: 1.2 });
      expect(await isSpeakOn(s)).toBe(true);
      expect((await getPrepSettings(s)).speed).toBe(1.2);
      await setSpeakOn(s, false);
      expect(await isSpeakOn(s)).toBe(false);
      expect((await getPrepSettings(s)).speed).toBe(1.2);
    } finally {
      await close();
    }
  });
});
