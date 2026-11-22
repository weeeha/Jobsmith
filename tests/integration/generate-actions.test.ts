import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { createFakeDriver } from "@/lib/ai/fake";
import { freeMeter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { northwindResume } from "../helpers/resume-fixtures";

const harness = vi.hoisted(() => ({
  db: undefined as Db | undefined,
  userId: "",
  afterCallbacks: [] as (() => unknown)[],
  ai: null as unknown,
}));

vi.mock("@/lib/auth/session", () => ({ requireUser: async () => ({ id: harness.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: (() => unknown) | Promise<unknown>) => {
    harness.afterCallbacks.push(typeof task === "function" ? task : () => task);
  },
}));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (id: string) => actual.scoped(harness.db!, id) };
});
vi.mock("@/lib/generate/deps", () => ({
  generateDeps: () => ({
    ai: harness.ai,
    meter: freeMeter,
    now: () => new Date("2026-11-22T10:00:00Z"),
    modelWrite: "fake-writer",
    gate: async () => ({ ok: true }),
  }),
}));

const actions = await import("@/app/(app)/jobs/[slug]/generate-actions");

async function runAfter() {
  for (const cb of harness.afterCallbacks.splice(0)) await cb();
}

let close: () => Promise<void>;
let s: Scoped;
let jobId: string;

beforeEach(async () => {
  if (close) await close();
  const t = await makeTestDb();
  close = t.close;
  harness.db = t.db;
  harness.afterCallbacks = [];
  harness.ai = createFakeDriver();
  const user = await createTestUser(t.db, `act-${Math.random().toString(36).slice(2)}@example.com`);
  harness.userId = user.id;
  s = scoped(t.db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  jobId = job.id;
  await s.opportunity.update(jobId, { postingMd: "Company: Northwind Traders\nRole: Product Designer\n\nOwn tracking." });
});

describe("startGenerationAction", () => {
  it("rejects an unknown task or a bad id as invalid", async () => {
    expect(await actions.startGenerationAction({ task: "poem", opportunityId: jobId })).toMatchObject({ ok: false, code: "invalid" });
    expect(await actions.startGenerationAction({ task: "tailored_cv", opportunityId: "nope" })).toMatchObject({ ok: false, code: "invalid" });
    expect(await actions.startGenerationAction({ task: "tailored_cv", opportunityId: jobId, note: "n".repeat(501) })).toMatchObject({ ok: false, code: "invalid" });
    expect(await s.generation.listForOpportunity(jobId, 10)).toEqual([]);
  });

  it("starts a run and finishes it in the after() callback", async () => {
    const result = await actions.startGenerationAction({ task: "tailored_cv", opportunityId: jobId });
    expect(result).toMatchObject({ ok: true, data: { reused: false } });
    if (!result.ok) return;
    expect((await s.generation.getById(result.data.generationId))?.status).toBe("running");
    expect(harness.afterCallbacks).toHaveLength(1);
    await runAfter();
    expect((await s.generation.getById(result.data.generationId))?.status).toBe("done");
  });

  it("registers one after() callback for a double click", async () => {
    const first = await actions.startGenerationAction({ task: "tailored_cv", opportunityId: jobId });
    const second = await actions.startGenerationAction({ task: "tailored_cv", opportunityId: jobId });
    expect(second).toMatchObject({ ok: true, data: { reused: true } });
    expect(first.ok && second.ok && first.data.generationId === second.data.generationId).toBe(true);
    expect(harness.afterCallbacks).toHaveLength(1);
  });

  it("answers with the plain message for a refusal and queues nothing", async () => {
    harness.ai = null;
    const result = await actions.startGenerationAction({ task: "tailored_cv", opportunityId: jobId });
    expect(result).toMatchObject({ ok: false, code: "ai_off" });
    expect(harness.afterCallbacks).toHaveLength(0);
  });
});

describe("retryGenerationAction", () => {
  it("starts a new run for a failed one, with retry_of and the same scope and note", async () => {
    const failed = await s.generation.insert({
      task: "tailored_cv",
      opportunityId: jobId,
      status: "failed",
      errorCode: "ai_timeout",
      inputs: { note: "Lead with tracking" },
    });
    const result = await actions.retryGenerationAction(failed.id);
    expect(result).toMatchObject({ ok: true, data: { reused: false } });
    if (!result.ok) return;
    const row = await s.generation.getById(result.data.generationId);
    expect(row).toMatchObject({ task: "tailored_cv", opportunityId: jobId, retryOf: failed.id });
    expect((row?.inputs as { note: string }).note).toBe("Lead with tracking");
  });

  it("refuses a run that is not failed, and another user's run", async () => {
    const done = await s.generation.insert({ task: "tailored_cv", opportunityId: jobId, status: "done" });
    expect(await actions.retryGenerationAction(done.id)).toMatchObject({ ok: false, code: "invalid" });
    const other = scoped(harness.db!, (await createTestUser(harness.db!, "someone-else@example.com")).id);
    const theirs = await other.generation.insert({ task: "tailored_cv", status: "failed" });
    expect(await actions.retryGenerationAction(theirs.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await actions.retryGenerationAction("not-a-uuid")).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("page module", () => {
  it("exports maxDuration 300 on the job page", async () => {
    vi.doMock("@/lib/ai", () => ({ getAiDriver: () => null }));
    const source = (await import("node:fs")).readFileSync("app/(app)/jobs/[slug]/page.tsx", "utf8");
    expect(source).toMatch(/export const maxDuration = 300;/);
  });
});
