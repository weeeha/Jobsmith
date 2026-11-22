import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser, seedOneOfEach } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";

const FUNNEL_JOB_KEYS = ["id", "companyId", "companyName", "source", "createdAt", "status", "closedReason", "closedAt", "closedStageId", "currentStageId"];
const FUNNEL_STAGE_KEYS = ["id", "opportunityId", "kind", "position", "status", "enteredAt", "completedAt"];
const SENT_KEYS = ["opportunityId", "kind"];

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `funnel-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const ids = await seedOneOfEach(s);
  return { s, ids, close };
}

describe("funnel loaders", () => {
  it("listForFunnel rows have exactly the documented keys and no content column", async () => {
    const { s, ids, close } = await setup();
    try {
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "document_sent", meta: { key: "cv", version: 1, title: "CV" } });
      const [job] = await s.opportunity.listForFunnel();
      expect(Object.keys(job).sort()).toEqual([...FUNNEL_JOB_KEYS].sort());
      expect(job.companyName).toBe("Acme Robotics");
      const [stage] = await s.stage.listForFunnel();
      expect(Object.keys(stage).sort()).toEqual([...FUNNEL_STAGE_KEYS].sort());
      const [sent] = await s.event.listSentDocumentKinds();
      expect(Object.keys(sent).sort()).toEqual([...SENT_KEYS].sort());
    } finally {
      await close();
    }
  });

  it("listSentDocumentKinds resolves cv and cover_letter through (opportunity, key, version) and ignores an event whose artifact is gone", async () => {
    const { s, ids, close } = await setup();
    try {
      await s.artifact.insert({
        opportunityId: ids.opportunityId, companyId: null, stageId: null, key: "cover-letter", version: 1, kind: "cover_letter",
        title: "Letter", bodyMd: "# Letter", contentHash: "h-cl", sourceHash: "h-cl", origin: "pushed",
      });
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "document_sent", meta: { key: "cv", version: 1, title: "CV" } });
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "document_sent", meta: { key: "cover-letter", version: 1, title: "Letter" } });
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "document_sent", meta: { key: "cv", version: 9, title: "Gone" } });
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "document_sent", meta: { key: "cv", version: "x", title: "Odd" } });
      await s.event.insert({ opportunityId: ids.opportunityId, kind: "note", meta: { key: "cv", version: 1 } });
      const rows = await s.event.listSentDocumentKinds();
      expect(rows.map((r) => r.kind).sort()).toEqual(["cover_letter", "cv"]);
    } finally {
      await close();
    }
  });

  it("an event with Apply's extra meta (format, exportId) resolves the same way", async () => {
    const { s, ids, close } = await setup();
    try {
      await s.event.insert({
        opportunityId: ids.opportunityId, kind: "document_sent",
        meta: { key: "cv", version: 1, title: "CV", format: "pdf", exportId: "exp-1" },
      });
      expect(await s.event.listSentDocumentKinds()).toEqual([{ opportunityId: ids.opportunityId, kind: "cv" }]);
    } finally {
      await close();
    }
  });
});
