import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { fingerprintOf } from "@/lib/debrief/fingerprint";
import { listDebriefRows } from "@/lib/debrief/list";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-12-01T12:00:00Z");
const YESTERDAY = new Date("2026-11-30T15:00:00Z");
const NEXT_WEEK = new Date("2026-12-08T15:00:00Z");

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await seedProfile(s, { timezone: "UTC" });
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  const byKind = (kind: string) => stages.find((st) => st.kind === kind)!;
  return { s, close, oppId: created.id, byKind };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function addDebrief(c: Ctx, stageId: string, extra: { appliedAt?: Date; reviewedAt?: Date } = {}) {
  return c.s.debrief.insert({
    opportunityId: c.oppId,
    stageId,
    artifactKey: `debrief-${stageId}`,
    input: "form",
    occurredAt: YESTERDAY,
    ...extra,
  });
}

async function addSuggestions(c: Ctx, debriefId: string, stageId: string, statuses: ("pending" | "accepted" | "rejected")[], appliedAt: Date | null = null) {
  await c.s.debriefSuggestion.insertMany(
    statuses.map((status, position) => ({
      debriefId,
      opportunityId: c.oppId,
      stageId,
      position,
      kind: "follow_up" as const,
      analyzer: "form" as const,
      status,
      appliedAt: status === "accepted" ? appliedAt : null,
      payload: { v: 1, text: `Follow-up ${position}`, dueOn: null },
      fingerprint: fingerprintOf({ kind: "follow_up", stageId, target: `t-${position}` }),
    })),
  );
}

describe("listDebriefRows", () => {
  it("lists a past interview stage with no debrief as 'none', and never Saved, Applied or a future stage", async () => {
    const c = await setup("none@example.com");
    try {
      const screen = c.byKind("recruiter_screen");
      const manager = c.byKind("hiring_manager");
      await c.s.stage.update(screen.id, { scheduledAt: YESTERDAY });
      await c.s.stage.update(manager.id, { scheduledAt: NEXT_WEEK });
      await c.s.stage.update(c.byKind("applied").id, { scheduledAt: YESTERDAY });
      const rows = await listDebriefRows(c.s, c.oppId, NOW);
      expect(rows.map((r) => r.stageId)).toEqual([screen.id]);
      expect(rows[0]).toMatchObject({ stageLabel: screen.label, stageKind: "recruiter_screen", state: "none", latestDebriefId: null, toReview: 0, appliedAt: null });
      expect(rows[0].scheduledAt?.toISOString()).toBe(YESTERDAY.toISOString());
    } finally {
      await c.close();
    }
  });

  it("counts pending and accepted-but-unapplied suggestions as waiting to review", async () => {
    const c = await setup("pending@example.com");
    try {
      const screen = c.byKind("recruiter_screen");
      await c.s.stage.update(screen.id, { scheduledAt: YESTERDAY });
      const d = await addDebrief(c, screen.id);
      await addSuggestions(c, d.id, screen.id, ["pending", "accepted", "accepted", "pending", "rejected"]);
      const [row] = await listDebriefRows(c.s, c.oppId, NOW);
      expect(row).toMatchObject({ state: "pending", latestDebriefId: d.id, toReview: 4 });
    } finally {
      await c.close();
    }
  });

  it("reads 'applied' with the applied date once nothing waits", async () => {
    const c = await setup("applied@example.com");
    try {
      const screen = c.byKind("recruiter_screen");
      await c.s.stage.update(screen.id, { scheduledAt: YESTERDAY });
      const appliedAt = new Date("2026-11-30T18:00:00Z");
      const d = await addDebrief(c, screen.id, { appliedAt });
      await addSuggestions(c, d.id, screen.id, ["accepted", "accepted", "rejected"], appliedAt);
      const [row] = await listDebriefRows(c.s, c.oppId, NOW);
      expect(row).toMatchObject({ state: "applied", toReview: 0 });
      expect(row.appliedAt?.toISOString()).toBe(appliedAt.toISOString());
    } finally {
      await c.close();
    }
  });

  it("reads 'reviewed' when the user finished reviewing without applying", async () => {
    const c = await setup("reviewed@example.com");
    try {
      const screen = c.byKind("recruiter_screen");
      await c.s.stage.update(screen.id, { scheduledAt: YESTERDAY });
      const d = await addDebrief(c, screen.id, { reviewedAt: NOW });
      await addSuggestions(c, d.id, screen.id, ["pending"]);
      const [row] = await listDebriefRows(c.s, c.oppId, NOW);
      expect(row).toMatchObject({ state: "reviewed", toReview: 1 });
    } finally {
      await c.close();
    }
  });

  it("keeps an unscheduled stage that already has a debrief", async () => {
    const c = await setup("unscheduled@example.com");
    try {
      const panel = c.byKind("panel_final");
      const d = await addDebrief(c, panel.id);
      const rows = await listDebriefRows(c.s, c.oppId, NOW);
      expect(rows.map((r) => r.latestDebriefId)).toEqual([d.id]);
    } finally {
      await c.close();
    }
  });

  it("never shows another user's debriefs", async () => {
    const c = await setup("mine@example.com");
    try {
      const rows = await listDebriefRows(c.s, "00000000-0000-4000-8000-000000000000", NOW);
      expect(rows).toEqual([]);
    } finally {
      await c.close();
    }
  });
});
