import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";

async function twoUsers() {
  const { db, close } = await makeTestDb();
  const a = scoped(db, (await createTestUser(db, `a-${crypto.randomUUID()}@example.com`)).id);
  const b = scoped(db, (await createTestUser(db, `b-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, a, b };
}

async function company(s: Scoped, name: string, nameKey: string) {
  return s.company.insert({ name, nameKey });
}

async function constraintOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { constraint?: string; cause?: { constraint?: string } };
    return e.constraint ?? e.cause?.constraint ?? String(error);
  }
  return undefined;
}

describe("company_alias scoped helpers", () => {
  it("unique on (user_id, name_key): a second alias with the same key for the same user throws constraint company_alias_user_name_key_unique; another user may reuse it", async () => {
    const { close, a, b } = await twoUsers();
    try {
      const nw = await company(a, "Northwind", "northwind");
      await a.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      const thrown = await constraintOf(
        a.companyAlias.insert({ companyId: nw.id, name: "Northwind-Labs", nameKey: "northwindlabs", source: "rename" }),
      );
      expect(thrown).toContain("company_alias_user_name_key_unique");
      const nwB = await company(b, "Northwind", "northwind");
      const reused = await b.companyAlias.insert({ companyId: nwB.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expect(reused.userId).toBe(b.userId);
    } finally {
      await close();
    }
  });

  it("source accepts 'rename' and 'merge' only; merged_company_id has no foreign key (a random uuid is accepted)", async () => {
    const { db, close, a } = await twoUsers();
    try {
      const nw = await company(a, "Northwind", "northwind");
      const merged = await a.companyAlias.insert({
        companyId: nw.id,
        name: "Northwind Labs",
        nameKey: "northwindlabs",
        source: "merge",
        mergedCompanyId: crypto.randomUUID(),
      });
      expect(merged.source).toBe("merge");
      await expect(
        db.insert(schema.companyAlias).values({ userId: a.userId, companyId: nw.id, name: "X", nameKey: "x", source: "bogus" } as never),
      ).rejects.toThrow();
    } finally {
      await close();
    }
  });

  it("deleting the company cascades its aliases", async () => {
    const { db, close, a } = await twoUsers();
    try {
      const nw = await company(a, "Northwind", "northwind");
      await a.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      await db.delete(schema.company).where(eq(schema.company.id, nw.id));
      expect(await a.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("findByNameKey, listForCompany and deleteById see only the caller's rows", async () => {
    const { close, a, b } = await twoUsers();
    try {
      const nw = await company(a, "Northwind", "northwind");
      const alias = await a.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expect((await a.companyAlias.findByNameKey("northwindlabs"))?.id).toBe(alias.id);
      expect(await b.companyAlias.findByNameKey("northwindlabs")).toBeNull();
      expect((await a.companyAlias.listForCompany(nw.id)).map((r) => r.id)).toEqual([alias.id]);
      expect(await b.companyAlias.listForCompany(nw.id)).toEqual([]);
      expect(await b.companyAlias.deleteById(alias.id)).toBeNull();
      expect((await a.companyAlias.deleteById(alias.id))?.id).toBe(alias.id);
      expect(await a.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("reassign moves every alias of one company to another with source 'merge' and merged_company_id set", async () => {
    const { close, a } = await twoUsers();
    try {
      const nw = await company(a, "Northwind", "northwind");
      const labs = await company(a, "Northwind Labs", "northwindlabs");
      await a.companyAlias.insert({ companyId: labs.id, name: "NW Labs", nameKey: "nwlabs", source: "rename" });
      await a.companyAlias.insert({ companyId: labs.id, name: "Northwind Research", nameKey: "northwindresearch", source: "rename" });
      expect(await a.companyAlias.reassign(labs.id, nw.id, labs.id)).toBe(2);
      const rows = await a.companyAlias.listForCompany(nw.id);
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.source).toBe("merge");
        expect(row.mergedCompanyId).toBe(labs.id);
      }
      expect(await a.companyAlias.listForCompany(labs.id)).toEqual([]);
    } finally {
      await close();
    }
  });
});
