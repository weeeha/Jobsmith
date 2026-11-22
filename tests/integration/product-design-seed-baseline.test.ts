import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedJobs } from "@/lib/demo/seed-jobs";

// Taken before the pack refactor. Pay fields stay out of the snapshot so a later task can remove them on purpose.
async function seeded() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "baseline@example.com");
  const s = scoped(db, user.id);
  await seedJobs(s);
  const board = await s.opportunity.listBoard();
  const closed = await s.opportunity.listClosed();
  return { board, closed, close };
}

describe("product design seed baseline", () => {
  it("seeds six jobs in the shapes today's seed produces", async () => {
    const { board, closed, close } = await seeded();
    try {
      const rows = [
        ...board.map((c) => [c.companyName, c.roleTitle, c.location, c.workMode, c.stage.kind, c.stage.label, false]),
        ...closed.map((c) => [c.companyName, c.roleTitle, null, null, null, c.closedStageLabel, true]),
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])));
      expect(rows).toHaveLength(6);
      expect(rows).toMatchSnapshot();
    } finally {
      await close();
    }
  });

  it("two seeded jobs carry pay today", async () => {
    const { board, close } = await seeded();
    try {
      expect(board.filter((c) => c.compMin !== null).length).toBe(2);
    } finally {
      await close();
    }
  });
});
