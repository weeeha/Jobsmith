import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { boardIndex, boardMatch } from "@/lib/feed/dedupe";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-11-29T12:00:00.000Z");

describe("Feed board matching through an alias", () => {
  it("boardIndex finds a job at the merged company for a listing that still carries the old name, the same answer boardMatch gives", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "dedupe-alias@example.com")).id);
      const created = expectOk(await createOpportunity(s, { companyName: "Northwind", roleTitle: "Product Designer" }, NOW));
      const nw = (await s.company.list())[0];
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "merge" });
      const parts = { companyName: "Northwind Labs", roleTitle: "Product Designer", location: null, url: "https://boards.greenhouse.io/nwlabs/jobs/1" };
      const index = await boardIndex(s);
      expect(index(parts)).toEqual({ id: created.id, slug: created.slug });
      expect(await boardMatch(s, parts)).toEqual({ id: created.id, slug: created.slug });
      expect(index({ ...parts, companyName: "Contoso" })).toBeNull();
    } finally {
      await close();
    }
  });
});
