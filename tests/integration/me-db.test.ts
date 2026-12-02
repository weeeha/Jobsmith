import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { getProfile, profileInputSchema, saveProfile } from "@/lib/profile";
import { saveMeSection } from "@/lib/profile/me";
import { EMPTY_ME } from "@/lib/me/doc";
import { expectFail, expectOk } from "../helpers/result";

describe("me document store", () => {
  it("saving one section leaves the others as they are", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "me-sections@example.com");
      const a = scoped(db, user.id);
      const b = scoped(db, user.id); // a second handle, as a stale form would hold
      expectOk(await saveMeSection(a, "about", { about: "Product designer." }));
      expectOk(await saveMeSection(b, "skills", { skills: [{ name: "Design", skills: ["Figma"] }] }));
      const me = (await getProfile(a)).me;
      expect(me.about).toBe("Product designer.");
      expect(me.skills[0].skills).toEqual(["Figma"]);
    } finally {
      await close();
    }
  });

  it("saving the header writes the headline", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "me-header@example.com");
      const s = scoped(db, user.id);
      const me = expectOk(await saveMeSection(s, "header", { name: "Lena Hartmann", headline: "Design lead", location: "Berlin", links: [] }));
      expect(me.name).toBe("Lena Hartmann");
      const view = await getProfile(s);
      expect(view.headline).toBe("Design lead");
      expect(view.me.location).toBe("Berlin");
    } finally {
      await close();
    }
  });

  it("saving Me leaves resumeMd untouched", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "me-resume@example.com");
      const s = scoped(db, user.id);
      expectOk(await saveProfile(s, profileInputSchema.parse({ headline: "", timezone: "UTC", resumeMd: "# Resume" })));
      expectOk(await saveMeSection(s, "about", { about: "Hello" }));
      expect((await getProfile(s)).resumeMd).toBe("# Resume");
    } finally {
      await close();
    }
  });

  it("refuses a bad section and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "me-bad@example.com");
      const s = scoped(db, user.id);
      expectFail(await saveMeSection(s, "about", { about: "x".repeat(2001) }), "invalid");
      expect((await getProfile(s)).me).toEqual(EMPTY_ME);
    } finally {
      await close();
    }
  });

  it("another user's profile is not touched", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "me-alice@example.com");
      const bob = await createTestUser(db, "me-bob@example.com");
      expectOk(await saveMeSection(scoped(db, alice.id), "about", { about: "Alice" }));
      expect((await getProfile(scoped(db, bob.id))).me).toEqual(EMPTY_ME);
    } finally {
      await close();
    }
  });
});
