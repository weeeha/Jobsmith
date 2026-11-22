import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { TERMS_VERSION } from "@/lib/legal/version";

vi.mock("@/lib/env", () => ({ env: () => ({ AI: null, TRUSTED_ORIGINS: [] }) }));
vi.mock("@/lib/hosted/features", () => ({ features: () => ({ hosted: true }) }));
vi.mock("@/lib/ai", () => ({ getAiDriver: () => null }));

const { hostedGate } = await import("@/lib/generate/deps");

describe("hostedGate on a hosted copy", () => {
  it("needs a verified address and the current terms", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "gate@example.com");
      const s = scoped(db, user.id);
      expect(await hostedGate(s)).toEqual({ ok: false, code: "terms_required" });
      await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id));
      expect(await hostedGate(s)).toEqual({ ok: false, code: "terms_required" });
      await s.profile.acceptTerms("an-older-version", new Date());
      expect(await hostedGate(s)).toEqual({ ok: false, code: "terms_required" });
      await s.profile.acceptTerms(TERMS_VERSION, new Date());
      expect(await hostedGate(s)).toEqual({ ok: true });
    } finally {
      await close();
    }
  });
});
