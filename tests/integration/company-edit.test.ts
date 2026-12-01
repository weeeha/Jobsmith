import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { updateCompany, removeAlias } from "@/lib/companies/edit";
import { createOpportunity } from "@/lib/pipeline/create";
import { expectOk, expectFail } from "../helpers/result";
import { dedupeHash } from "@/lib/intake/dedupe";

const NOW = new Date("2026-11-29T12:00:00.000Z");

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `edit-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, s };
}

async function job(s: Scoped, companyName: string, roleTitle: string) {
  const created = expectOk(await createOpportunity(s, { companyName, roleTitle }, NOW));
  return (await s.opportunity.getById(created.id))!;
}

describe("updateCompany: the moved company-details cases", () => {
  it("updates the given fields", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner2@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const opportunity = await s.opportunity.getById(id);
      expectOk(
        await updateCompany(s, opportunity!.companyId, {
          domain: "acme.example",
          industry: "Robotics",
        }),
      );
      const company = await s.company.getById(opportunity!.companyId);
      expect(company?.domain).toBe("acme.example");
      expect(company?.industry).toBe("Robotics");
    } finally {
      await close();
    }
  });

  it("rejects invalid input and a wrong-tenant company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice2@example.com");
      const bob = await createTestUser(db, "bob2@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      const { id } = await seedOpportunity(a);
      const opportunity = await a.opportunity.getById(id);
      expectFail(await updateCompany(a, opportunity!.companyId, { careersUrl: "not-a-url" }), "invalid");
      expectFail(await updateCompany(b, opportunity!.companyId, { domain: "hacked.example" }), "not_found");
    } finally {
      await close();
    }
  });

  // The Edit company dialog has no separate "clear" control either, same
  // as Edit details above - a blank optional field is sent as `null` and
  // clears the column, not silently ignored. Every field here (domain,
  // careersUrl, size, industry, hq, notesMd) accepts `null` for exactly
  // that reason.
  it("stores null for careersUrl and hq when sent as null, clearing them", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "clearer2@example.com");
      const s = scoped(db, user.id);
      const { id } = await seedOpportunity(s);
      const opportunity = await s.opportunity.getById(id);
      expectOk(
        await updateCompany(s, opportunity!.companyId, {
          careersUrl: "https://example.com/careers",
          hq: "Remote",
        }),
      );
      expectOk(await updateCompany(s, opportunity!.companyId, { careersUrl: null, hq: null }));
      const company = await s.company.getById(opportunity!.companyId);
      expect(company?.careersUrl).toBeNull();
      expect(company?.hq).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("updateCompany: rename and aliases", () => {
  it("rename: the name and name_key change, the old name becomes an alias with source 'rename', every job at the company gets a fresh dedupe_hash, slugs never change", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Northwind Labs", "Product Designer");
      const b = await job(s, "Northwind Labs", "Researcher");
      const result = expectOk(await updateCompany(s, a.companyId, { name: "Northwind" }));
      expect(result).toEqual({ renamed: true, aliasAdded: true, rehashed: 2 });
      const company = await s.company.getById(a.companyId);
      expect(company).toMatchObject({ name: "Northwind", nameKey: "northwind" });
      const aliases = await s.companyAlias.listForCompany(a.companyId);
      expect(aliases.map((r) => [r.name, r.nameKey, r.source])).toEqual([["Northwind Labs", "northwindlabs", "rename"]]);
      for (const before of [a, b]) {
        const after = await s.opportunity.getById(before.id);
        expect(after?.slug).toBe(before.slug);
        expect(after?.dedupeHash).toBe(dedupeHash({ companyName: "Northwind", roleTitle: before.roleTitle, location: before.location }));
      }
    } finally {
      await close();
    }
  });

  it("a capitalization fix ('NORTHWIND' to 'Northwind') keeps the key, adds no alias and rehashes nothing", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "NORTHWIND", "Product Designer");
      const result = expectOk(await updateCompany(s, a.companyId, { name: "Northwind" }));
      expect(result).toEqual({ renamed: true, aliasAdded: false, rehashed: 0 });
      expect((await s.company.getById(a.companyId))?.name).toBe("Northwind");
      expect(await s.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("'Northwind Inc' to 'Northwind' shares the key 'northwind' (legal suffix folds), so it saves as a capitalization-style rename: no alias, no rehash, no name_taken against itself", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Northwind Inc", "Product Designer");
      expect((await s.company.getById(a.companyId))?.nameKey).toBe("northwind");
      expect(expectOk(await updateCompany(s, a.companyId, { name: "Northwind" }))).toEqual({ renamed: true, aliasAdded: false, rehashed: 0 });
      expect(await s.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("renaming to a name whose key belongs to another company returns name_taken with that company's id and name and writes nothing", async () => {
    const { s, close } = await setup();
    try {
      const labs = await job(s, "Northwind Labs", "Product Designer");
      const nw = await job(s, "Northwind", "Researcher");
      const result = await updateCompany(s, labs.companyId, { name: "northwind", industry: "Robotics" });
      expect(result).toEqual({
        ok: false,
        code: "name_taken",
        message: "Northwind is already a company.",
        other: { id: nw.companyId, name: "Northwind" },
      });
      expect(await s.company.getById(labs.companyId)).toMatchObject({ name: "Northwind Labs", industry: null });
      expect(await s.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("renaming to a name whose key is another company's alias returns name_taken with the owning company", async () => {
    const { s, close } = await setup();
    try {
      const contoso = await job(s, "Contoso", "Product Designer");
      const nw = await job(s, "Northwind", "Researcher");
      await s.companyAlias.insert({ companyId: nw.companyId, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      const result = await updateCompany(s, contoso.companyId, { name: "Northwind Labs" });
      expect(result).toMatchObject({ ok: false, code: "name_taken", other: { id: nw.companyId, name: "Northwind" } });
    } finally {
      await close();
    }
  });

  it("renaming to a key that is this company's own alias removes that alias and does not add one for the old name twice", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Northwind Labs", "Product Designer");
      expectOk(await updateCompany(s, a.companyId, { name: "Northwind" }));
      const back = expectOk(await updateCompany(s, a.companyId, { name: "Northwind Labs" }));
      expect(back).toEqual({ renamed: true, aliasAdded: true, rehashed: 1 });
      const aliases = await s.companyAlias.listForCompany(a.companyId);
      expect(aliases.map((r) => r.nameKey)).toEqual(["northwind"]);
      expect((await s.company.getById(a.companyId))?.nameKey).toBe("northwindlabs");
    } finally {
      await close();
    }
  });

  it("an alias with the old key is added in the same transaction as the rename (rollback on a thrown error leaves the old name)", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Northwind Labs", "Product Designer");
      const failing: Scoped = {
        ...s,
        transaction: (fn) =>
          s.transaction((tx) =>
            fn({
              ...tx,
              opportunity: {
                ...tx.opportunity,
                update: async () => {
                  throw new Error("boom");
                },
              },
            }),
          ),
      };
      await expect(updateCompany(failing, a.companyId, { name: "Northwind" })).rejects.toThrow("boom");
      expect((await s.company.getById(a.companyId))?.name).toBe("Northwind Labs");
      expect(await s.companyAlias.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("tracked company: changing careersUrl, atsKind, atsOrg or atsRegion returns link_locked 'Change the link from the tracking line.'; resending the same values is allowed; tracked itself never changes here", async () => {
    const { s, close } = await setup();
    try {
      const c = await s.company.insert({
        name: "Northwind",
        nameKey: "northwind",
        tracked: true,
        careersUrl: "https://boards.greenhouse.io/northwind",
        atsKind: "greenhouse",
        atsOrg: "northwind",
      });
      for (const patch of [
        { careersUrl: "https://boards.greenhouse.io/other" },
        { atsKind: "lever" as const },
        { atsOrg: "other" },
        { atsRegion: "eu" as const },
      ]) {
        expect(await updateCompany(s, c.id, patch)).toEqual({
          ok: false,
          code: "link_locked",
          message: "Change the link from the tracking line.",
        });
      }
      expectOk(
        await updateCompany(s, c.id, {
          careersUrl: "https://boards.greenhouse.io/northwind",
          atsKind: "greenhouse",
          atsOrg: "northwind",
          atsRegion: "us",
          industry: "Robotics",
        }),
      );
      expect(await s.company.getById(c.id)).toMatchObject({ tracked: true, industry: "Robotics" });
    } finally {
      await close();
    }
  });

  it("untracked company: careers link, ats kind, org and region are editable", async () => {
    const { s, close } = await setup();
    try {
      const c = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      expectOk(
        await updateCompany(s, c.id, { careersUrl: "https://jobs.lever.co/northwind", atsKind: "lever", atsOrg: "northwind", atsRegion: "eu" }),
      );
      expect(await s.company.getById(c.id)).toMatchObject({ careersUrl: "https://jobs.lever.co/northwind", atsKind: "lever", atsOrg: "northwind", atsRegion: "eu", tracked: false });
    } finally {
      await close();
    }
  });

  it("removeAlias deletes only that company's alias; another company's alias id is not_found", async () => {
    const { s, close } = await setup();
    try {
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      const contoso = await s.company.insert({ name: "Contoso", nameKey: "contoso" });
      const alias = await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expectFail(await removeAlias(s, contoso.id, alias.id), "not_found");
      expectOk(await removeAlias(s, nw.id, alias.id));
      expect(await s.companyAlias.listAll()).toEqual([]);
      expectFail(await removeAlias(s, nw.id, alias.id), "not_found");
    } finally {
      await close();
    }
  });

  it("another user's company is not_found", async () => {
    const { db, close, s } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "other-edit@example.com")).id);
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      expectFail(await updateCompany(other, nw.id, { name: "Hacked" }), "not_found");
      expect((await s.company.getById(nw.id))?.name).toBe("Northwind");
    } finally {
      await close();
    }
  });
});

describe("updateCompany lock order", () => {
  it("a rename locks the company's jobs before the company row, the order every other writer uses", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Northwind Labs", "Product Designer");
      const calls: string[] = [];
      const spying: Scoped = {
        ...s,
        transaction: (fn) =>
          s.transaction((tx) =>
            fn({
              ...tx,
              opportunity: {
                ...tx.opportunity,
                lockAllForCompany: async (id: string) => (calls.push(`jobs:${id}`), tx.opportunity.lockAllForCompany(id)),
              },
              company: { ...tx.company, lockById: async (id: string) => (calls.push(`company:${id}`), tx.company.lockById(id)) },
            }),
          ),
      };
      expectOk(await updateCompany(spying, a.companyId, { name: "Northwind" }));
      expect(calls).toEqual([`jobs:${a.companyId}`, `company:${a.companyId}`]);
    } finally {
      await close();
    }
  });
});
