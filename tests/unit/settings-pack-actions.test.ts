import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { choosePackAction } from "@/app/(app)/settings/actions";
import { makeTestDb, createTestUser } from "../helpers/db";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { expectFail, expectOk } from "../helpers/result";
import { parsePack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";

const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "", authed: true, revalidate: vi.fn() }));

vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!harness.authed) throw new Error("not signed in");
    return { id: harness.userId };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: harness.revalidate }));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

afterEach(() => {
  resetRegistry();
  harness.authed = true;
  harness.revalidate.mockReset();
});

describe("choosePackAction", () => {
  it("requires the user", async () => {
    harness.authed = false;
    await expect(choosePackAction("product-design")).rejects.toThrow("not signed in");
  });

  it("rejects an unknown id and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      harness.db = db;
      const user = await createTestUser(db, "a@example.com");
      harness.userId = user.id;
      expectFail(await choosePackAction("nope"), "unknown_pack");
      expect(harness.revalidate).not.toHaveBeenCalled();
      expect(await scoped(db, user.id).profile.get()).toBeNull();
    } finally {
      await close();
    }
  });

  it("chooses an installed pack and revalidates the layout", async () => {
    const { db, close } = await makeTestDb();
    try {
      harness.db = db;
      const user = await createTestUser(db, "b@example.com");
      harness.userId = user.id;
      const parsed = parsePack(validMinimal);
      if (!parsed.ok) throw new Error("fixture invalid");
      withRegistry([parsed.pack]);
      const data = expectOk(await choosePackAction("valid-minimal"));
      expect(data.packId).toBe("valid-minimal");
      expect(harness.revalidate).toHaveBeenCalledWith("/", "layout");
    } finally {
      await close();
    }
  });
});
