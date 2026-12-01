import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { northwindResume } from "../helpers/resume-fixtures";
import { createFakeDriver } from "@/lib/ai/fake";
import { freeMeter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";

const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "", after: [] as (() => unknown)[], ai: null as unknown }));

vi.mock("@/lib/auth/session", () => ({ requireUser: async () => ({ id: harness.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: (() => unknown) | Promise<unknown>) => {
    harness.after.push(typeof task === "function" ? task : () => task);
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

const { writeNewVersionAction } = await import("@/app/(app)/research-actions");

let close: () => Promise<void>;
let s: Scoped;
let slug: string;
let jobId: string;

beforeEach(async () => {
  if (close) await close();
  const t = await makeTestDb();
  close = t.close;
  harness.db = t.db;
  harness.after = [];
  harness.ai = createFakeDriver();
  const user = await createTestUser(t.db, `wnv-${Math.random().toString(36).slice(2)}@example.com`);
  harness.userId = user.id;
  s = scoped(t.db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  jobId = job.id;
  await s.opportunity.update(jobId, { postingMd: "Company: Northwind Traders\nRole: Product Designer\n\nOwn tracking." });
  slug = (await s.opportunity.getById(jobId))!.slug;
});

describe("writeNewVersionAction", () => {
  it("starts the fit brief run and finishes it in the after() callback; a double click queues once", async () => {
    const first = await writeNewVersionAction(slug);
    const second = await writeNewVersionAction(slug);
    expect(first.ok && second.ok && first.data.runId === second.data.runId).toBe(true);
    expect(harness.after).toHaveLength(1);
    for (const cb of harness.after.splice(0)) await cb();
    expect((await s.artifact.getLatest({ opportunityId: jobId }, "fit-brief"))?.origin).toBe("generated");
  });

  it("answers an unknown slug with not_found and AI off with Hosted's copy, queueing nothing", async () => {
    expect(await writeNewVersionAction("no-such-job")).toMatchObject({ ok: false, code: "not_found" });
    harness.ai = null;
    expect(await writeNewVersionAction(slug)).toMatchObject({
      ok: false,
      code: "ai_off",
      message: "Writing is not set up on this copy. Ask whoever runs it to turn on an AI provider.",
    });
    expect(harness.after).toHaveLength(0);
  });

  it("cannot reach another user's job", async () => {
    const other = await createTestUser(harness.db!, "wnv-other@example.com");
    harness.userId = other.id;
    expect(await writeNewVersionAction(slug)).toMatchObject({ ok: false, code: "not_found" });
  });
});
