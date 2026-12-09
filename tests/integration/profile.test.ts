import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { getProfile, getSearchStartedOn, profileInputSchema, saveProfile, saveSearchStartedOn } from "@/lib/profile";
import { preferencesInputSchema } from "@/lib/preferences/schema";
import { getPreferences, savePreferences } from "@/lib/preferences/save";
import { EMPTY_ME } from "@/lib/me/doc";
import { expectFail, expectOk } from "../helpers/result";

describe("profile store", () => {
  it("reads UTC and empty fields before anything is saved", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-empty@example.com");
      expect(await getProfile(scoped(db, user.id))).toEqual({ headline: null, timezone: "UTC", resumeMd: null, me: EMPTY_ME });
    } finally {
      await close();
    }
  });

  it("saves and clears, and leaves preferences alone", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-owner@example.com");
      const s = scoped(db, user.id);
      const prefs = expectOk(
        await savePreferences(
          s,
          preferencesInputSchema.parse({
            titles: ["Design lead"], seniority: [], locations: [], workModes: [], compFloor: null, compTarget: null,
            currency: "USD", mustHaves: [], dealbreakers: [], industriesAvoid: [], sizeMin: null, sizeMax: null,
            scoreThreshold: 70, followUpDays: 7, savedDays: 3,
          }),
        ),
      );
      expectOk(await saveProfile(s, profileInputSchema.parse({ headline: "Designer", timezone: "Europe/Berlin", resumeMd: "# Demo" })));
      expect(await getProfile(s)).toEqual({ headline: "Designer", timezone: "Europe/Berlin", resumeMd: "# Demo", me: EMPTY_ME });

      expectOk(await saveProfile(s, profileInputSchema.parse({ headline: "", timezone: "UTC", resumeMd: "" })));
      expect(await getProfile(s)).toEqual({ headline: null, timezone: "UTC", resumeMd: null, me: EMPTY_ME });
      expect(await getPreferences(s)).toEqual(prefs);
    } finally {
      await close();
    }
  });

  it("keeps each user's profile apart", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "profile-alice@example.com");
      const bob = await createTestUser(db, "profile-bob@example.com");
      expectOk(await saveProfile(scoped(db, alice.id), profileInputSchema.parse({ headline: "Alice", timezone: "UTC", resumeMd: "" })));
      expect((await getProfile(scoped(db, bob.id))).headline).toBeNull();
    } finally {
      await close();
    }
  });

  it("saveSearchStartedOn accepts a past date, clears with null and rejects bad or future dates", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-start@example.com");
      const s = scoped(db, user.id);
      const now = new Date("2026-11-20T12:00:00Z");
      expect(await getSearchStartedOn(s)).toBeNull();
      expect(expectOk(await saveSearchStartedOn(s, "2026-09-01", now))).toBe("2026-09-01");
      expect(await getSearchStartedOn(s)).toBe("2026-09-01");
      expect(expectOk(await saveSearchStartedOn(s, "2026-11-20", now))).toBe("2026-11-20");
      for (const bad of ["2026-02-30", "yesterday", "2026-11-21", "2026-9-1"]) {
        const result = await saveSearchStartedOn(s, bad, now);
        expectFail(result, "invalid");
        if (!result.ok) expect(result.message).toBe("Enter a date that is not in the future.");
      }
      expect(await getSearchStartedOn(s)).toBe("2026-11-20");
      expect(expectOk(await saveSearchStartedOn(s, null, now))).toBeNull();
      expect(await getSearchStartedOn(s)).toBeNull();
    } finally {
      await close();
    }
  });

  it("saveSearchStartedOn compares days in the profile zone", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-start-zone@example.com");
      const s = scoped(db, user.id);
      await saveProfile(s, profileInputSchema.parse({ headline: "", timezone: "Pacific/Auckland", resumeMd: "" }));
      const now = new Date("2026-11-20T12:00:00Z"); // already 2026-11-21 in Auckland
      expect(expectOk(await saveSearchStartedOn(s, "2026-11-21", now))).toBe("2026-11-21");
      expectFail(await saveSearchStartedOn(s, "2026-11-22", now), "invalid");
    } finally {
      await close();
    }
  });

  it("upsert ignores packId and packVersion", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-upsert-pack@example.com");
      const s = scoped(db, user.id);
      const row = await s.profile.upsert({ headline: "x", packId: "sales", packVersion: 5 } as never);
      expect(row.packId).toBe("product-design");
      expect(row.packVersion).toBe(1);
    } finally {
      await close();
    }
  });

  it("setPack creates the row when the user has none and updates both columns in one call", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "profile-setpack@example.com");
      const s = scoped(db, user.id);
      expect(await s.profile.get()).toBeNull();
      const created = await s.profile.setPack("sales", 2);
      expect([created.packId, created.packVersion]).toEqual(["sales", 2]);
      await s.profile.upsert({ headline: "kept" });
      const updated = await s.profile.setPack("data", 3);
      expect([updated.packId, updated.packVersion, updated.headline]).toEqual(["data", 3, "kept"]);
    } finally {
      await close();
    }
  });
});

describe("profile hosted columns", () => {
  it("acceptTerms stores the version and a time", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "terms@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({ headline: "Designer" });
      const now = new Date("2026-12-01T09:30:00Z");
      await s.profile.acceptTerms("2026-12-01", now);
      const row = await s.profile.get();
      expect(row?.termsVersion).toBe("2026-12-01");
      expect(row?.termsAcceptedAt?.toISOString()).toBe(now.toISOString());
      expect(row?.headline).toBe("Designer");
    } finally {
      await close();
    }
  });

  it("touchLastSeen writes once per day", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "seen@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({});
      expect(await s.profile.touchLastSeen("2026-12-01")).toBe(true);
      expect(await s.profile.touchLastSeen("2026-12-01")).toBe(false);
      expect(await s.profile.touchLastSeen("2026-12-02")).toBe(true);
      expect((await s.profile.get())?.lastSeenOn).toBe("2026-12-02");
    } finally {
      await close();
    }
  });

  it("touchLastSeen creates the row when the account has no profile yet", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "seen-new@example.com");
      const s = scoped(db, user.id);
      expect(await s.profile.touchLastSeen("2026-12-01")).toBe(true);
      expect((await s.profile.get())?.lastSeenOn).toBe("2026-12-01");
    } finally {
      await close();
    }
  });

  it("two profiles cannot share an email_key", async () => {
    const { db, close } = await makeTestDb();
    try {
      const one = await createTestUser(db, "one@example.com");
      const two = await createTestUser(db, "two@example.com");
      await scoped(db, one.id).profile.setEmailKey("ab@gmail.com");
      await expect(scoped(db, two.id).profile.setEmailKey("ab@gmail.com")).rejects.toThrow();
    } finally {
      await close();
    }
  });

  it("upsert drops a smuggled hosted column", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "smuggle@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({ termsVersion: "x", emailKey: "y" } as never);
      const row = await s.profile.get();
      expect(row?.termsVersion).toBeNull();
      expect(row?.emailKey).toBeNull();
    } finally {
      await close();
    }
  });
});
