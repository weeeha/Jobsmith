import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { buildFunnelInput, seedFunnelSearch } from "../fixtures/funnel/search";

describe("funnel fixture", () => {
  it("the real pipeline writes the same stages, closes and sent documents as the plain rows", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "funnel-seed@example.com");
      const s = scoped(db, user.id);
      const ids = await seedFunnelSearch(s);
      const plain = buildFunnelInput("all");
      const [jobs, stages, sent] = [await s.opportunity.listForFunnel(), await s.stage.listForFunnel(), await s.event.listSentDocumentKinds()];
      expect(jobs).toHaveLength(12);

      for (const [n, realId] of ids) {
        const plainId = `j${n}`;
        const real = jobs.find((j) => j.id === realId)!;
        const want = plain.jobs.find((j) => j.id === plainId)!;
        expect({ status: real.status, reason: real.closedReason, closedAt: real.closedAt, source: real.source })
          .toEqual({ status: want.status, reason: want.closedReason, closedAt: want.closedAt, source: want.source });
        const realStages = stages.filter((st) => st.opportunityId === realId).map(({ kind, position, status, enteredAt, completedAt }) => ({ kind, position, status, enteredAt, completedAt }));
        const wantStages = plain.stages.filter((st) => st.opportunityId === plainId).map(({ kind, position, status, enteredAt, completedAt }) => ({ kind, position, status, enteredAt, completedAt }));
        expect(realStages, `J${n}`).toEqual(wantStages);
        const kindOf = (id: string | null, list: typeof stages) => list.find((st) => st.id === id)?.kind ?? null;
        expect(kindOf(real.currentStageId, stages), `J${n} current`).toBe(kindOf(want.currentStageId, plain.stages));
        expect(kindOf(real.closedStageId, stages), `J${n} closed at`).toBe(kindOf(want.closedStageId, plain.stages));
      }

      const sentByNumber = (list: { opportunityId: string; kind: string }[], toN: (id: string) => number) =>
        list.map((r) => `${toN(r.opportunityId)}:${r.kind}`).sort();
      const numberOfReal = (id: string) => [...ids].find(([, v]) => v === id)![0];
      expect(sentByNumber(sent, numberOfReal)).toEqual(sentByNumber(plain.sentKinds, (id) => Number(id.slice(1))));
    } finally {
      await close();
    }
  });
});
