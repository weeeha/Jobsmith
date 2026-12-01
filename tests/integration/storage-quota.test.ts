import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { createFakeDriver } from "@/lib/ai/fake";
import { dbMeter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { MB } from "@/lib/billing/plans";
import { applyPush } from "@/lib/bridge/push";
import type { BridgeDeps } from "@/lib/bridge/auth";
import { bridgeError } from "@/lib/bridge/http";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { startGeneration } from "@/lib/generate/start";
import { collectExport } from "@/lib/export/collect";
import { QUOTA_MESSAGE, checkStorageQuota, storageUsed } from "@/lib/quota/storage";
import { northwindResume } from "../helpers/resume-fixtures";
import { createOpportunity } from "@/lib/pipeline/create";

// The quota is a hosted feature: turn the switch on for this file.
vi.mock("@/lib/hosted/features", () => ({
  features: () => ({
    hosted: true,
    publicSignup: true,
    emailVerification: true,
    passwordReset: true,
    credits: true,
    billing: false,
    legal: true,
    admin: true,
    storageQuota: true,
  }),
}));

const NOW = new Date("2026-11-22T10:00:00Z");

function art(s: Scoped, opportunityId: string, key: string, bodyMd: string) {
  return s.artifact.insert({
    opportunityId,
    companyId: null,
    stageId: null,
    key,
    version: 1,
    kind: "cv",
    title: key,
    bodyMd,
    contentHash: key,
    sourceHash: key,
    origin: "pushed",
  });
}

// An asset row stands for stored audio of this many bytes; no object is made.
function fillWith(s: Scoped, bytes: number) {
  return s.asset.insert({ kind: "tts_segment", storageKey: `u/x/${crypto.randomUUID()}`, contentType: "audio/mpeg", bytes, sha256: "x" });
}

async function setup(plan: "trial" | "free" = "free") {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `quota-${Math.random().toString(36).slice(2)}@example.com`);
  await seedCreditsFor(db, user.id, { plan, allowance: 50, now: NOW });
  const s = scoped(db, user.id);
  const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", postingText: "Own the dashboard." });
  if (!created.ok) throw new Error(created.message);
  const opportunity = (await s.opportunity.getById(created.data.id))!;
  return { db, close, s, opportunity };
}

describe("storageUsed", () => {
  it("counts octets of multi-byte text and adds asset bytes", async () => {
    const { close, s, opportunity } = await setup();
    try {
      await art(s, opportunity.id, "a", "x".repeat(1000));
      await art(s, opportunity.id, "b", "é".repeat(1000)); // 2,000 octets
      await art(s, opportunity.id, "c", "x".repeat(3000));
      expect(await storageUsed(s)).toBe(6000);
      await fillWith(s, 4000);
      expect(await storageUsed(s)).toBe(10_000);
      const other = scoped(s.db, (await createTestUser(s.db, "q-other@example.com")).id);
      expect(await storageUsed(other)).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("writes over the quota", () => {
  it("a push answers quota_storage with the bridge 403 and writes nothing", async () => {
    const { db, close, s, opportunity } = await setup();
    try {
      await fillWith(s, 100 * MB);
      const deps: BridgeDeps = { db, now: () => NOW, revalidate: () => {}, requestId: () => "req" };
      const result = await applyPush(deps, s, {
        opportunity,
        dryRun: false,
        now: NOW,
        inputs: [{ key: "cv", kind: "cv", title: null, scope: "opportunity", stage: null, bodyMd: "# CV" }],
      });
      expect(result).toMatchObject({ ok: false, code: "quota_storage", message: QUOTA_MESSAGE });
      expect(await s.artifact.listKeys({ opportunityId: opportunity.id })).toEqual([]);
      const response = bridgeError("quota_storage", "req");
      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatchObject({ code: "quota_storage", message: QUOTA_MESSAGE });
      // A dry run adds nothing and is not refused.
      const dry = await applyPush(deps, s, {
        opportunity,
        dryRun: true,
        now: NOW,
        inputs: [{ key: "cv", kind: "cv", title: null, scope: "opportunity", stage: null, bodyMd: "# CV" }],
      });
      expect(dry.ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("a paste answers quota_storage and writes nothing", async () => {
    const { close, s, opportunity } = await setup();
    try {
      await fillWith(s, 100 * MB);
      const result = await pasteArtifact(s, opportunity.id, { target: { mode: "new" }, title: "CV", kind: "cv", stageId: null, bodyMd: "# CV\nBody" });
      expect(result).toMatchObject({ ok: false, code: "quota_storage" });
      expect(await s.artifact.listKeys({ opportunityId: opportunity.id })).toEqual([]);
    } finally {
      await close();
    }
  });

  it("starting a generation fails with no row and no reservation", async () => {
    const { db, close, s, opportunity } = await setup("trial");
    try {
      await seedProfile(s, { resumeMd: northwindResume() });
      await s.opportunity.update(opportunity.id, { postingMd: "Company: Northwind Traders\nRole: Product Designer\n\nOwn it." });
      await fillWith(s, 250 * MB);
      const result = await startGeneration(
        s,
        { task: "fit_brief", opportunityId: opportunity.id },
        { ai: createFakeDriver(), meter: dbMeter({ globalCap: () => 100_000 }), now: () => NOW, modelWrite: "fake-writer", gate: async () => ({ ok: true }) },
      );
      expect(result).toMatchObject({ ok: false, code: "quota_storage" });
      expect(await s.generation.listForOpportunity(opportunity.id, 10)).toEqual([]);
      expect((await s.creditAccount.get())?.allowance).toBe(50);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("reading, exporting and deleting still work at 100 percent", async () => {
    const { close, s, opportunity } = await setup();
    try {
      await art(s, opportunity.id, "cv", "# CV");
      await fillWith(s, 100 * MB);
      expect((await checkStorageQuota(s, { addBytes: 1, now: NOW })).ok).toBe(false);
      expect((await s.artifact.getLatest({ opportunityId: opportunity.id }, "cv"))?.bodyMd).toBe("# CV");
      const exported = await collectExport(s, { email: "a@example.com", name: "A", createdAt: NOW }, NOW);
      expect(exported.artifacts.length).toBe(1);
      const [asset] = await s.asset.listAll();
      expect(await s.asset.delete(asset.id)).not.toBeNull();
      expect((await checkStorageQuota(s, { addBytes: 1, now: NOW })).ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("an account under the limit writes as before", async () => {
    const { db, close, s, opportunity } = await setup();
    try {
      const deps: BridgeDeps = { db, now: () => NOW, revalidate: () => {}, requestId: () => "req" };
      const result = await applyPush(deps, s, {
        opportunity,
        dryRun: false,
        now: NOW,
        inputs: [{ key: "cv", kind: "cv", title: null, scope: "opportunity", stage: null, bodyMd: "# CV" }],
      });
      expect(result.ok).toBe(true);
    } finally {
      await close();
    }
  });
});
