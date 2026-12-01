import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { resolveCompany, nameKeyTakenBy } from "@/lib/companies/match";

async function setup() {
  const { db, close } = await makeTestDb();
  const a = scoped(db, (await createTestUser(db, `m-${crypto.randomUUID()}@example.com`)).id);
  const b = scoped(db, (await createTestUser(db, `n-${crypto.randomUUID()}@example.com`)).id);
  return { close, a, b };
}

describe("resolveCompany", () => {
  it("match order: an exact name key wins over an alias; an alias key returns the owning company with via 'alias'; neither returns null", async () => {
    const { close, a } = await setup();
    try {
      const nw = await a.company.insert({ name: "Northwind", nameKey: "northwind" });
      const labs = await a.company.insert({ name: "Northwind Labs", nameKey: "northwindlabs" });
      await a.companyAlias.insert({ companyId: nw.id, name: "NW Research", nameKey: "nwresearch", source: "rename" });
      expect(await resolveCompany(a, "Northwind Labs")).toEqual({ company: labs, via: "name" });
      expect(await resolveCompany(a, "NW Research")).toEqual({ company: nw, via: "alias" });
      expect(await resolveCompany(a, "Contoso")).toBeNull();
      expect(await resolveCompany(a, "   ")).toBeNull();
    } finally {
      await close();
    }
  });

  it("a legal suffix still folds: 'Northwind Inc' matches the company 'Northwind' (companyNameKey)", async () => {
    const { close, a } = await setup();
    try {
      const nw = await a.company.insert({ name: "Northwind", nameKey: "northwind" });
      expect((await resolveCompany(a, "Northwind Inc"))?.company.id).toBe(nw.id);
    } finally {
      await close();
    }
  });

  it("another user's alias never matches", async () => {
    const { close, a, b } = await setup();
    try {
      const nw = await a.company.insert({ name: "Northwind", nameKey: "northwind" });
      await a.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expect(await resolveCompany(b, "Northwind Labs")).toBeNull();
      expect(await nameKeyTakenBy(b, "northwindlabs")).toBeNull();
    } finally {
      await close();
    }
  });

  it("nameKeyTakenBy does the same lookup by key", async () => {
    const { close, a } = await setup();
    try {
      const nw = await a.company.insert({ name: "Northwind", nameKey: "northwind" });
      await a.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expect((await nameKeyTakenBy(a, "northwind"))?.via).toBe("name");
      expect(await nameKeyTakenBy(a, "northwindlabs")).toEqual({ company: nw, via: "alias" });
      expect(await nameKeyTakenBy(a, "contoso")).toBeNull();
    } finally {
      await close();
    }
  });
});
