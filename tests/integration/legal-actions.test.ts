import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { TERMS_VERSION } from "@/lib/legal/version";

const state = vi.hoisted(() => ({ userId: "", scopedFor: undefined as undefined | ((id: string) => unknown) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => ({ id: state.userId }) }));
vi.mock("@/lib/db/scoped", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (id: string) => state.scopedFor!(id) };
});
vi.mock("@/lib/hosted/features", () => ({ features: () => ({ legal: true }) }));

import { acceptTermsAction } from "@/app/(app)/legal-actions";

describe("acceptTermsAction", () => {
  beforeEach(() => {
    state.userId = "";
  });

  it("writes the current version and a time for the caller only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await createTestUser(db, "a@example.com");
      const b = await createTestUser(db, "b@example.com");
      await scoped(db, b.id).profile.upsert({ headline: "B" });
      state.userId = a.id;
      state.scopedFor = (id) => scoped(db, id);
      await acceptTermsAction();
      const rowA = await scoped(db, a.id).profile.get();
      const rowB = await scoped(db, b.id).profile.get();
      expect(rowA?.termsVersion).toBe(TERMS_VERSION);
      expect(rowA?.termsAcceptedAt).toBeInstanceOf(Date);
      expect(rowB?.termsVersion).toBeNull();
    } finally {
      await close();
    }
  });
});
