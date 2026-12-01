import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedCredits, T0 } from "../helpers/ledger";
import { scoped } from "@/lib/db/scoped";
import { assertNotSuspended } from "@/lib/credits/suspension";
import { applyPush } from "@/lib/bridge/push";
import type { BridgeDeps } from "@/lib/bridge/auth";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { createOpportunity } from "@/lib/pipeline/create";
import { collectExport } from "@/lib/export/collect";
import { handleResumeUpload, type UploadDeps } from "@/lib/onboarding/upload";
import { createFakeDriver } from "@/lib/ai/fake";
import { northwindResume } from "../helpers/resume-fixtures";

async function setup() {
  const { db, close } = await makeTestDb();
  const { userId, s } = await seedCredits(db, "susp@example.com", { allowance: 20 });
  const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  if (!created.ok) throw new Error(created.message);
  const opportunity = (await s.opportunity.getById(created.data.id))!;
  await s.creditAccount.update({ suspendedAt: T0, suspendedReason: "abuse" });
  return { db, close, userId, s, opportunity };
}

describe("a suspended account", () => {
  it("assertNotSuspended refuses it and passes an account that is not", async () => {
    const { db, close, s } = await setup();
    try {
      expect(await assertNotSuspended(s)).toMatchObject({ ok: false, code: "suspended" });
      const other = await seedCredits(db, "fine@example.com", { allowance: 1 });
      expect((await assertNotSuspended(other.s)).ok).toBe(true);
      const none = scoped(db, (await createTestUser(db, "norows@example.com")).id);
      expect((await assertNotSuspended(none)).ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("is refused a push and a paste, and a dry run still answers", async () => {
    const { db, close, s, opportunity } = await setup();
    try {
      const deps: BridgeDeps = { db, now: () => T0, revalidate: () => {}, requestId: () => "req" };
      const input = { opportunity, now: T0, inputs: [{ key: "cv", kind: "cv" as const, title: null, scope: "opportunity" as const, stage: null, bodyMd: "# CV" }] };
      expect(await applyPush(deps, s, { ...input, dryRun: false })).toMatchObject({ ok: false, code: "suspended" });
      expect((await applyPush(deps, s, { ...input, dryRun: true })).ok).toBe(true);
      expect(await pasteArtifact(s, opportunity.id, { target: { mode: "new" }, title: "CV", kind: "cv", stageId: null, bodyMd: "# CV" })).toMatchObject({
        ok: false,
        code: "suspended",
      });
      expect(await s.artifact.listKeys({ opportunityId: opportunity.id })).toEqual([]);
    } finally {
      await close();
    }
  });

  it("is refused a resume upload with code suspended and no row", async () => {
    const { db, close, userId, s } = await setup();
    try {
      const deps: UploadDeps = {
        user: { id: userId },
        scope: (id) => scoped(db, id),
        ai: createFakeDriver(),
        trustedOrigins: ["http://localhost:3000"],
        now: () => T0,
      };
      const out = await handleResumeUpload(
        new Request("http://localhost:3000/api/upload/resume", {
          method: "POST",
          body: JSON.stringify({ text: northwindResume() }),
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        }),
        deps,
      );
      expect(out).toMatchObject({ status: 403, body: { ok: false, code: "suspended" } });
      expect(await s.generation.listForOpportunity("00000000-0000-4000-8000-000000000000", 5)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("keeps reading, export and delete", async () => {
    const { close, s, opportunity } = await setup();
    try {
      expect(await s.opportunity.getById(opportunity.id)).not.toBeNull();
      const exported = await collectExport(s, { email: "susp@example.com", name: "S", createdAt: T0 }, T0);
      expect(exported.opportunities.length).toBe(1);
      // Deleting the account never asks whether it is suspended.
      expect(fs.readFileSync(path.resolve(__dirname, "../../lib/account/delete.ts"), "utf8")).not.toMatch(/suspen/i);
    } finally {
      await close();
    }
  });
});
