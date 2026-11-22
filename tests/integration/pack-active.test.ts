import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { scoped } from "@/lib/db/scoped";
import { getActivePack } from "@/lib/packs/active";
import { parsePack, type Pack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";

function fixturePack(): Pack {
  const parsed = parsePack(validMinimal);
  if (!parsed.ok) throw new Error("fixture invalid");
  return parsed.pack;
}

afterEach(() => resetRegistry());

describe("getActivePack", () => {
  it("reads a user with no profile row as product-design version 1", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "a@example.com");
      const active = await getActivePack(scoped(db, user.id));
      expect(active.pack.id).toBe("product-design");
      expect([active.storedId, active.storedVersion, active.fallback]).toEqual(["product-design", 1, false]);
    } finally {
      await close();
    }
  });

  it("returns the stored pack when it is installed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "b@example.com");
      const s = scoped(db, user.id);
      withRegistry([fixturePack()]);
      await s.profile.setPack("valid-minimal", 1);
      const active = await getActivePack(s);
      expect(active.pack.id).toBe("valid-minimal");
      expect(active.fallback).toBe(false);
    } finally {
      await close();
    }
  });

  it("falls back to product design when the stored id is not installed and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "c@example.com");
      const s = scoped(db, user.id);
      await s.profile.setPack("sales", 3);
      const before = await s.profile.get();
      const active = await getActivePack(s);
      expect(active.pack.id).toBe("product-design");
      expect(active.fallback).toBe(true);
      expect([active.storedId, active.storedVersion]).toEqual(["sales", 3]);
      expect(await s.profile.get()).toEqual(before);
    } finally {
      await close();
    }
  });
});
