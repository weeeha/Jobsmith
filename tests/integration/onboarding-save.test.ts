import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createDraft, getDraft } from "@/lib/onboarding/draft";
import { plainDraft } from "@/lib/onboarding/extract-resume";
import { saveOnboarding, skipOnboarding } from "@/lib/onboarding/save";
import { parsePreferences } from "@/lib/preferences/schema";

const now = new Date("2026-11-22T10:00:00Z");
const suggestions = {
  titles: ["Product Designer", "UX Designer"],
  seniority: ["senior" as const],
  locations: ["Montreal"],
  workModes: ["hybrid" as const],
};
const meta = { modelId: null, inputTokens: null, outputTokens: null, ms: 1, resumeHash: "h" };

async function twoUsers() {
  const t = await makeTestDb();
  const a = scoped(t.db, (await createTestUser(t.db, "a@example.com")).id);
  const b = scoped(t.db, (await createTestUser(t.db, "b@example.com")).id);
  return { ...t, a, b };
}

const input = (generationId: string | null, overrides: Record<string, unknown> = {}) => ({
  resumeMd: "# Riley Example\n\nProduct designer.",
  headline: "Product designer in Montreal",
  suggestions,
  generationId,
  ...overrides,
});

describe("saveOnboarding", () => {
  it("fills every empty preference list from the suggestions", async () => {
    const { a, close } = await twoUsers();
    try {
      const result = await saveOnboarding(a, input(null), now);
      expect(result).toEqual({ ok: true, data: { filled: ["titles", "seniority", "locations", "workModes"] } });
      const row = await a.profile.get();
      const prefs = parsePreferences(row?.preferences);
      expect(prefs.titles).toEqual(["Product Designer", "UX Designer"]);
      expect(prefs.seniority).toEqual(["senior"]);
      expect(prefs.locations).toEqual(["Montreal"]);
      expect(prefs.workModes).toEqual(["hybrid"]);
    } finally {
      await close();
    }
  });

  it("never replaces a list the user already filled", async () => {
    const { a, close } = await twoUsers();
    try {
      await a.profile.upsert({ preferences: { titles: ["Staff Designer"] } });
      const result = await saveOnboarding(a, input(null), now);
      expect(result).toEqual({ ok: true, data: { filled: ["seniority", "locations", "workModes"] } });
      const prefs = parsePreferences((await a.profile.get())?.preferences);
      expect(prefs.titles).toEqual(["Staff Designer"]);
      expect(prefs.locations).toEqual(["Montreal"]);
    } finally {
      await close();
    }
  });

  it("keeps other preference fields as they were", async () => {
    const { a, close } = await twoUsers();
    try {
      await a.profile.upsert({ preferences: { compFloor: 90000, scoreThreshold: 55, currency: "CAD" } });
      await saveOnboarding(a, input(null), now);
      const prefs = parsePreferences((await a.profile.get())?.preferences);
      expect([prefs.compFloor, prefs.scoreThreshold, prefs.currency]).toEqual([90000, 55, "CAD"]);
    } finally {
      await close();
    }
  });

  it("saves resume and headline, sets onboarded_at and clears the draft", async () => {
    const { a, close } = await twoUsers();
    try {
      const id = await createDraft(a, plainDraft("text", "ai_off"), meta, now);
      await saveOnboarding(a, input(id), now);
      const row = await a.profile.get();
      expect(row?.resumeMd).toBe("# Riley Example\n\nProduct designer.");
      expect(row?.headline).toBe("Product designer in Montreal");
      expect(row?.onboardedAt).toEqual(now);
      expect(await getDraft(a, id, now)).toBeNull();
    } finally {
      await close();
    }
  });

  it("refuses a headline over 200 characters or an empty resume and writes nothing", async () => {
    const { a, close } = await twoUsers();
    try {
      const long = await saveOnboarding(a, input(null, { headline: "h".repeat(201) }), now);
      expect(long.ok).toBe(false);
      if (!long.ok) expect(long.code).toBe("invalid");
      const empty = await saveOnboarding(a, input(null, { resumeMd: "   " }), now);
      expect(empty.ok).toBe(false);
      expect(await a.profile.get()).toBeNull();
    } finally {
      await close();
    }
  });

  it("rolls the profile write back when the draft clear throws", async () => {
    const { a, close } = await twoUsers();
    try {
      const id = await createDraft(a, plainDraft("text", "ai_off"), meta, now);
      const broken: Scoped = {
        ...a,
        transaction: async (fn) =>
          a.transaction(async (tx) =>
            fn({
              ...tx,
              generation: {
                ...tx.generation,
                clearOutput: async () => {
                  throw new Error("boom");
                },
              },
            }),
          ),
      };
      await expect(saveOnboarding(broken, input(id), now)).rejects.toThrow("boom");
      expect(await a.profile.get()).toBeNull();
      expect(await getDraft(a, id, now)).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("changes the time zone only when a valid one is passed", async () => {
    const { a, close } = await twoUsers();
    try {
      await a.profile.upsert({ timezone: "America/Toronto" });
      await saveOnboarding(a, input(null), now);
      expect((await a.profile.get())?.timezone).toBe("America/Toronto");
      await saveOnboarding(a, input(null, { timezone: "Not/AZone" }), now);
      expect((await a.profile.get())?.timezone).toBe("America/Toronto");
      await saveOnboarding(a, input(null, { timezone: "Europe/Paris" }), now);
      expect((await a.profile.get())?.timezone).toBe("Europe/Paris");
    } finally {
      await close();
    }
  });

  it("does not touch user B's profile or draft", async () => {
    const { a, b, close } = await twoUsers();
    try {
      await b.profile.upsert({ headline: "B headline", resumeMd: "B resume" });
      const bDraft = await createDraft(b, plainDraft("b text", "ai_off"), meta, now);
      await saveOnboarding(a, input(bDraft), now);
      const rowB = await b.profile.get();
      expect(rowB).toMatchObject({ headline: "B headline", resumeMd: "B resume", onboardedAt: null });
      expect(await getDraft(b, bDraft, now)).not.toBeNull();
    } finally {
      await close();
    }
  });
});

describe("skipOnboarding", () => {
  it("sets onboarded_at and leaves the rest as it was", async () => {
    const { a, close } = await twoUsers();
    try {
      await a.profile.upsert({ headline: "H", resumeMd: "R", preferences: { titles: ["X"] } });
      await skipOnboarding(a, now);
      const row = await a.profile.get();
      expect(row).toMatchObject({ headline: "H", resumeMd: "R", onboardedAt: now });
      expect(parsePreferences(row?.preferences).titles).toEqual(["X"]);
    } finally {
      await close();
    }
  });

  it("works on an account with no profile row yet", async () => {
    const { a, close } = await twoUsers();
    try {
      await skipOnboarding(a, now);
      expect((await a.profile.get())?.onboardedAt).toEqual(now);
    } finally {
      await close();
    }
  });
});
