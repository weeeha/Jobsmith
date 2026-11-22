import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { expectFail, expectOk } from "../helpers/result";
import { scoped } from "@/lib/db/scoped";
import { choosePack } from "@/lib/packs/choose";
import { parsePack, type Pack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";

function versionTwo(): Pack {
  const parsed = parsePack({ ...validMinimal, version: 2 });
  if (!parsed.ok) throw new Error("fixture invalid");
  return parsed.pack;
}

afterEach(() => resetRegistry());

describe("choosePack", () => {
  it("updates both columns in one statement and returns the pack's version", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "a@example.com");
      const s = scoped(db, user.id);
      withRegistry([versionTwo()]);
      const data = expectOk(await choosePack(s, "valid-minimal"));
      expect(data).toEqual({ packId: "valid-minimal", packVersion: 2 });
      const row = await s.profile.get();
      expect([row?.packId, row?.packVersion]).toEqual(["valid-minimal", 2]);
    } finally {
      await close();
    }
  });

  it("returns unknown_pack for an unknown id and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "b@example.com");
      const s = scoped(db, user.id);
      expectFail(await choosePack(s, "nope"), "unknown_pack");
      expect(await s.profile.get()).toBeNull();
    } finally {
      await close();
    }
  });

  it("creates the profile row when none exists", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "c@example.com");
      const s = scoped(db, user.id);
      withRegistry([versionTwo()]);
      expect(await s.profile.get()).toBeNull();
      expectOk(await choosePack(s, "valid-minimal"));
      expect((await s.profile.get())?.packId).toBe("valid-minimal");
    } finally {
      await close();
    }
  });

  it("switching back to product design stamps version 1", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "d@example.com");
      const s = scoped(db, user.id);
      withRegistry([versionTwo()]);
      expectOk(await choosePack(s, "valid-minimal"));
      const data = expectOk(await choosePack(s, "product-design"));
      expect(data).toEqual({ packId: "product-design", packVersion: 1 });
      const row = await s.profile.get();
      expect([row?.packId, row?.packVersion]).toEqual(["product-design", 1]);
    } finally {
      await close();
    }
  });
});
