import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { createFakeDriver } from "@/lib/ai/fake";
import type { AiDriver } from "@/lib/ai/driver";
import { dbMeter } from "@/lib/credits/meter";
import { scoped } from "@/lib/db/scoped";
import { getDraft } from "@/lib/onboarding/draft";
import { handleResumeUpload, type UploadDeps } from "@/lib/onboarding/upload";
import { northwindResume } from "../helpers/resume-fixtures";

vi.mock("@/lib/auth/session", () => ({ getUser: async () => null, requireUser: async () => null }));

const ORIGIN = "http://localhost:3000";
const now = new Date("2026-11-22T10:00:00Z");

afterEach(() => vi.restoreAllMocks());

async function setup(credits: Parameters<typeof seedCreditsFor>[2], ai: AiDriver = createFakeDriver()) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "upload-metered@example.com");
  await seedCreditsFor(db, user.id, { now, ...credits });
  const deps: UploadDeps = {
    user: { id: user.id },
    scope: (id) => scoped(db, id),
    ai,
    trustedOrigins: [ORIGIN],
    now: () => now,
    meter: dbMeter({ globalCap: () => 100_000 }),
  };
  return { db, close, user, deps, s: scoped(db, user.id) };
}

const post = (text: string) =>
  new Request(`${ORIGIN}/api/upload/resume`, {
    method: "POST",
    body: JSON.stringify({ text }),
    headers: { "content-type": "application/json", origin: ORIGIN },
  });

describe("resume upload with the database meter", () => {
  it("spends 3 credits on the model call and keeps the cleaned draft", async () => {
    const { db, close, deps, s } = await setup({ allowance: 3 });
    try {
      const out = await handleResumeUpload(post(northwindResume()), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) return;
      const row = await s.generation.getById(out.body.generationId);
      expect(row?.credits).toBe(3);
      expect((await s.creditAccount.get())?.allowance).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("with 2 credits builds the draft from the read text, reason no_credits, and calls no model", async () => {
    const ai = createFakeDriver();
    const spy = vi.spyOn(ai, "generate");
    const { db, close, deps, s } = await setup({ allowance: 2 }, ai);
    try {
      const out = await handleResumeUpload(post(northwindResume()), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) return;
      const draft = await getDraft(s, out.body.generationId, now);
      expect(draft).toMatchObject({ cleanedMd: null, shown: "extracted", reason: "no_credits" });
      expect(draft?.extractedText).toContain("Northwind");
      expect(spy).not.toHaveBeenCalled();
      expect((await s.creditAccount.get())?.allowance).toBe(2);
      expect(await s.creditLedger.listAll()).toHaveLength(1);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("refunds the 3 credits when the driver fails", async () => {
    const { db, close, deps, s } = await setup({ allowance: 3 });
    try {
      const text = `${northwindResume()}\nResume fail\n`;
      const out = await handleResumeUpload(post(text), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) return;
      expect(await getDraft(s, out.body.generationId, now)).toMatchObject({ reason: "ai_failed" });
      expect((await s.creditAccount.get())?.allowance).toBe(3);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});
