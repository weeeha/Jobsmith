import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { makeTestDb } from "../helpers/db";
import { MERGE_HANDLED_REFERENCES } from "@/lib/companies/merge";
import { FEED_HANDLED_REFERENCES } from "@/lib/companies/merge-feed";

// Every foreign key that points at `company`, read from the database itself,
// must be handled by the merge. A table a later cycle adds fails this test
// until lib/companies/merge.ts (or its feed port) moves its rows.
//
// A text column that names a company document by key is not a foreign key,
// so this test cannot see it: a later cycle that adds one handles it in
// merge.ts in its own plan.

async function referencesToCompany(): Promise<string[]> {
  const { db, close } = await makeTestDb();
  try {
    // pg_constraint lists composite and single-column keys alike; user_id is
    // the tenant half of the composite keys, not a reference to a company.
    const result = await db.execute(sql`
      select c.conrelid::regclass::text as tbl, a.attname as col
      from pg_constraint c
      join lateral unnest(c.conkey) as k(attnum) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
      where c.contype = 'f' and c.confrelid = 'company'::regclass and a.attname <> 'user_id'
    `);
    const rows = (result as unknown as { rows: { tbl: string; col: string }[] }).rows;
    return [...new Set(rows.map((r) => `${r.tbl.replace(/^"|"$/g, "")}.${r.col}`))].sort();
  } finally {
    await close();
  }
}

describe("merge handles every reference to company", () => {
  it("the foreign key test from Task 48 passes with AWAITING_FEED_PORT removed: every reference is in MERGE_HANDLED_REFERENCES or FEED_HANDLED_REFERENCES", async () => {
    const found = await referencesToCompany();
    expect(found).toEqual([...MERGE_HANDLED_REFERENCES, ...FEED_HANDLED_REFERENCES].sort());
  });

  it("fk test reads single-column keys: feed_item.company_id (on delete set null, no composite name) is listed next to the composite keys", async () => {
    const found = await referencesToCompany();
    expect(found).toEqual(
      expect.arrayContaining([
        "opportunity.company_id",
        "person.company_id",
        "artifact.company_id",
        "company_alias.company_id",
        "feed_source.company_id",
        "feed_item.company_id",
      ]),
    );
    expect(found).toHaveLength(6);
  });
});
