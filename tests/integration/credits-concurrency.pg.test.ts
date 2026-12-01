// Real Postgres only. PGlite runs one transaction at a time, so it cannot show
// that the row lock in reserve works: this file can. Skipped unless
// JOBSMITH_PG_TEST_URL points at a database it may write to.
import path from "node:path";
import { describe, expect, it, afterAll } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "@/lib/db/client";
import { dbMeter } from "@/lib/credits/meter";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { globalUsage } from "@/lib/credits/global-day";
import { sql } from "drizzle-orm";

const url = process.env.JOBSMITH_PG_TEST_URL;

describe.skipIf(!url)("credit reservations on real Postgres", () => {
  const pool = new Pool({ connectionString: url, max: 30 });
  const db = createDb(pool);
  afterAll(async () => {
    await pool.end();
  });

  it("twenty parallel reservations of 6 against a balance of 60 give exactly ten", async () => {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(__dirname, "../../lib/db/migrations") });
    const email = `pg-${crypto.randomUUID()}@example.com`;
    const { userId, s } = await seedCredits(db, email, { allowance: 60, plan: "plus" });
    const meter = dbMeter({ globalCap: () => 1_000_000 });
    const results = await Promise.all(
      Array.from({ length: 20 }, () => meter.reserve(db, { userId, task: "tailored_cv", now: T0 })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect((await s.creditAccount.get())?.allowance).toBe(0);
    await assertLedgerMatchesBalance(db);
  });

  it("fifty parallel reservations of 1 against a global cap of 30 give exactly 30", async () => {
    const day = "2031-03-04";
    const now = new Date(`${day}T10:00:00Z`);
    await db.execute(sql`DELETE FROM usage_day WHERE day = ${day}`);
    const meter = dbMeter({ globalCap: () => 30 });
    const users = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        seedCredits(db, `pg-${i}-${crypto.randomUUID()}@example.com`, { allowance: 5, plan: "plus", now }),
      ),
    );
    const results = await Promise.all(
      users.map((u) => meter.reserve(db, { userId: u.userId, task: "score_fit", now })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(30);
    expect(await globalUsage(db, day)).toBe(30);
  });
});
