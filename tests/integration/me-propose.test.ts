import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { createFakeDriver } from "@/lib/ai/fake";
import { dbMeter } from "@/lib/credits/meter";
import { scoped } from "@/lib/db/scoped";
import { DEMO_RESUME_MD } from "@/lib/demo/me-resume";
import { proposeMe } from "@/lib/me/propose";

const now = new Date("2026-11-22T10:00:00Z");
afterEach(() => vi.restoreAllMocks());

async function setup(credits: Parameters<typeof seedCreditsFor>[2], resume: string | null = DEMO_RESUME_MD) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "me-propose@example.com");
  await seedCreditsFor(db, user.id, { now, ...credits });
  const s = scoped(db, user.id);
  if (resume !== null) await s.profile.upsert({ headline: null, timezone: "UTC", resumeMd: resume });
  const meter = dbMeter({ globalCap: () => 100_000 });
  return { db, close, s, deps: (ai: ReturnType<typeof createFakeDriver> | null) => ({ ai, meter, user: { id: user.id }, now }) };
}

describe("proposeMe", () => {
  it("charges once for the model and returns source model", async () => {
    const { db, close, s, deps } = await setup({ allowance: 3 });
    try {
      const ai = createFakeDriver();
      const out = await proposeMe(s, deps(ai));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.data.source).toBe("model");
      expect(out.data.reason).toBeNull();
      expect(out.data.sections.experience).toHaveLength(3);
      expect(ai.calls).toHaveLength(1);
      expect((await s.creditAccount.get())?.allowance).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("with AI off charges nothing and reads the headings", async () => {
    const { db, close, s, deps } = await setup({ allowance: 3 });
    try {
      const out = await proposeMe(s, deps(null));
      expect(out.ok && out.data).toMatchObject({ source: "headings", reason: "ai_off" });
      expect((await s.creditAccount.get())?.allowance).toBe(3);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("with too few credits calls no model and reads the headings", async () => {
    const { db, close, s, deps } = await setup({ allowance: 2 });
    try {
      const ai = createFakeDriver();
      const out = await proposeMe(s, deps(ai));
      expect(out.ok && out.data).toMatchObject({ source: "headings", reason: "no_credits" });
      expect(ai.calls).toHaveLength(0);
      expect((await s.creditAccount.get())?.allowance).toBe(2);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("refunds a failed call and falls back to the headings", async () => {
    const { db, close, s, deps } = await setup({ allowance: 3 });
    try {
      const ai = createFakeDriver({ extract_me: () => ({ error: "ai_error" }) });
      const out = await proposeMe(s, deps(ai));
      expect(out.ok && out.data).toMatchObject({ source: "headings", reason: "ai_failed" });
      expect(out.ok && out.data.sections.experience).toHaveLength(3);
      expect((await s.creditAccount.get())?.allowance).toBe(3);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("gives no_resume when none is saved", async () => {
    const { close, s, deps } = await setup({ allowance: 3 }, null);
    try {
      const ai = createFakeDriver();
      expect(await proposeMe(s, deps(ai))).toMatchObject({ ok: false, code: "no_resume" });
      expect(ai.calls).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("gives nothing_found when the headings find nothing and no model ran", async () => {
    const { close, s, deps } = await setup({ allowance: 3 }, "# Someone\n\nJust text.\n");
    try {
      expect(await proposeMe(s, deps(null))).toMatchObject({ ok: false, code: "nothing_found" });
    } finally {
      await close();
    }
  });

  it("logs counts and source only", async () => {
    const { close, s, deps } = await setup({ allowance: 3 });
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await proposeMe(s, deps(null));
      const line = log.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(line).toContain("[me] proposed");
      expect(line).not.toContain("Lena");
      expect(line).not.toContain("Fernhill");
    } finally {
      await close();
    }
  });
});
