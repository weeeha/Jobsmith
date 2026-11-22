import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { logDelete } from "./log";
import type { DeletionDeps, Found } from "./ports";

const IDENT = /^[a-z_][a-z0-9_]*$/;

// node-postgres and PGlite both answer db.execute with an object holding rows.
function rowsOf<T>(result: unknown): T[] {
  return (result as { rows: T[] }).rows;
}

// Every table in `public` with a user_id column, read from the catalog at run
// time so a table a later cycle adds is checked with no code change. The
// deletion job's own user_id is skipped: it holds the id until verification
// clears it, so counting it would fail every run.
export async function tablesWithUserId(db: Db): Promise<string[]> {
  const result = await db.execute(
    sql`select table_name from information_schema.columns
        where column_name = 'user_id' and table_schema = 'public' and table_name <> 'deletion_job'
        order by table_name`,
  );
  return rowsOf<{ table_name: string }>(result).map((row) => row.table_name);
}

async function countRows(db: Db, table: string, userId: string): Promise<number> {
  // A catalog name is safe to inline once it matches a plain identifier.
  if (!IDENT.test(table)) throw new Error("unexpected table name");
  const result = await db.execute(
    sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${userId}`,
  );
  return Number(rowsOf<{ n: number }>(result)[0]?.n ?? 0);
}

export async function verifyDeletion(
  db: Db,
  jobId: string,
  deps: DeletionDeps,
): Promise<{ status: "verified" | "failed"; found: Found }> {
  const [job] = await db.select().from(schema.deletionJob).where(eq(schema.deletionJob.id, jobId));
  const found: Found = { tables: {}, objects: 0, customer: false };
  if (!job) return { status: "failed", found };

  if (job.userId) {
    for (const table of await tablesWithUserId(db)) {
      const n = await countRows(db, table, job.userId);
      if (n > 0) found.tables[table] = n;
    }
    const [account] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, job.userId));
    if (account) found.tables.user = 1;
  }
  if (deps.storage) {
    found.objects = (await deps.storage.list(`u/${job.userHash}/`)).length;
  }
  if (deps.billing && job.customerId) {
    const exists = await deps.billing.customerExists(job.customerId);
    // A lookup that fails counts as found: nothing proves the customer is gone.
    found.customer = !exists.ok || exists.data;
  }

  const clean = Object.keys(found.tables).length === 0 && found.objects === 0 && !found.customer;
  const now = deps.now();
  if (clean) {
    await db
      .update(schema.deletionJob)
      .set({ status: "verified", userId: null, customerId: null, found, errorCode: null, verifiedAt: now })
      .where(eq(schema.deletionJob.id, jobId));
  } else {
    await db
      .update(schema.deletionJob)
      .set({ status: "failed", found, errorCode: "leftovers" })
      .where(eq(schema.deletionJob.id, jobId));
  }
  logDelete({
    jobId,
    status: clean ? "verified" : "failed",
    attempts: job.attempts,
    tables: Object.keys(found.tables).length,
    objects: found.objects,
    code: clean ? undefined : "leftovers",
  });
  return { status: clean ? "verified" : "failed", found };
}
