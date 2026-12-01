import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type CompanyAliasRow = typeof schema.companyAlias.$inferSelect;
export type CompanyAliasFields = Omit<
  typeof schema.companyAlias.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function companyAliasQueries(db: Db, userId: string) {
  const mine = eq(schema.companyAlias.userId, userId);
  return {
    async findByNameKey(nameKey: string): Promise<CompanyAliasRow | null> {
      const [row] = await db
        .select()
        .from(schema.companyAlias)
        .where(and(mine, eq(schema.companyAlias.nameKey, nameKey)));
      return row ?? null;
    },
    async listForCompany(companyId: string): Promise<CompanyAliasRow[]> {
      return db
        .select()
        .from(schema.companyAlias)
        .where(and(mine, eq(schema.companyAlias.companyId, companyId)))
        .orderBy(asc(schema.companyAlias.createdAt), asc(schema.companyAlias.id));
    },
    async listAll(): Promise<CompanyAliasRow[]> {
      return db
        .select()
        .from(schema.companyAlias)
        .where(mine)
        .orderBy(asc(schema.companyAlias.createdAt), asc(schema.companyAlias.id));
    },
    async insert(values: CompanyAliasFields): Promise<CompanyAliasRow> {
      const fields = stripScopedKeys(values);
      const [row] = await db
        .insert(schema.companyAlias)
        .values({ ...fields, userId })
        .returning();
      return row;
    },
    async deleteById(id: string): Promise<CompanyAliasRow | null> {
      const [row] = await db
        .delete(schema.companyAlias)
        .where(and(mine, eq(schema.companyAlias.id, id)))
        .returning();
      return row ?? null;
    },
    /** Moves every alias of one company to another as a merge alias. Returns the row count. */
    async reassign(fromCompanyId: string, toCompanyId: string, mergedCompanyId: string): Promise<number> {
      const rows = await db
        .update(schema.companyAlias)
        .set({ companyId: toCompanyId, source: "merge", mergedCompanyId, updatedAt: new Date() })
        .where(and(mine, eq(schema.companyAlias.companyId, fromCompanyId)))
        .returning({ id: schema.companyAlias.id });
      return rows.length;
    },
  };
}
