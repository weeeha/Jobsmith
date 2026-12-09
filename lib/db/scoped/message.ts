import { and, count, desc, eq, lt, or, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type MessageRow = typeof schema.message.$inferSelect;
export type MessageFields = Omit<typeof schema.message.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt">;
export type MessageUpdate = Partial<Omit<MessageFields, "opportunityId" | "source" | "externalId">>;

export function messageQueries(db: Db, userId: string) {
  const mine = eq(schema.message.userId, userId);

  // A person id from another user (or one that no longer exists) is stored as null.
  async function ownPersonId(personId: string | null | undefined): Promise<string | null> {
    if (!personId) return null;
    const [row] = await db
      .select({ id: schema.person.id })
      .from(schema.person)
      .where(and(eq(schema.person.id, personId), eq(schema.person.userId, userId)));
    return row?.id ?? null;
  }

  return {
    /** The new row, or null when a row with the same externalId is already on this job. */
    async insert(values: MessageFields): Promise<MessageRow | null> {
      const fields = stripScopedKeys(values);
      const personId = await ownPersonId(fields.personId);
      const [row] = await db
        .insert(schema.message)
        .values({ ...fields, personId, userId })
        .onConflictDoNothing({
          target: [schema.message.userId, schema.message.opportunityId, schema.message.externalId],
          where: sql`${schema.message.externalId} is not null`,
        })
        .returning();
      return row ?? null;
    },
    async findByExternalId(opportunityId: string, externalId: string): Promise<MessageRow | null> {
      const [row] = await db
        .select()
        .from(schema.message)
        .where(and(mine, eq(schema.message.opportunityId, opportunityId), eq(schema.message.externalId, externalId)));
      return row ?? null;
    },
    async getById(id: string): Promise<MessageRow | null> {
      const [row] = await db.select().from(schema.message).where(and(mine, eq(schema.message.id, id)));
      return row ?? null;
    },
    /** Newest first; `before` returns only rows older than that (sentAt, id) pair. */
    async listForOpportunity(
      opportunityId: string,
      opts: { limit?: number; before?: { sentAt: Date; id: string } } = {},
    ): Promise<MessageRow[]> {
      const before = opts.before
        ? or(
            lt(schema.message.sentAt, opts.before.sentAt),
            and(eq(schema.message.sentAt, opts.before.sentAt), lt(schema.message.id, opts.before.id)),
          )
        : undefined;
      const query = db
        .select()
        .from(schema.message)
        .where(and(mine, eq(schema.message.opportunityId, opportunityId), before))
        .orderBy(desc(schema.message.sentAt), desc(schema.message.id));
      return opts.limit === undefined ? query : query.limit(opts.limit);
    },
    async countForOpportunity(opportunityId: string): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(schema.message)
        .where(and(mine, eq(schema.message.opportunityId, opportunityId)));
      return row?.n ?? 0;
    },
    async listAll(): Promise<MessageRow[]> {
      return db.select().from(schema.message).where(mine).orderBy(desc(schema.message.sentAt), desc(schema.message.id));
    },
    async update(id: string, values: MessageUpdate): Promise<MessageRow | null> {
      const fields = stripScopedKeys(values) as MessageUpdate;
      const set: MessageUpdate & { updatedAt: Date } = { ...fields, updatedAt: new Date() };
      if ("personId" in fields) set.personId = await ownPersonId(fields.personId);
      const [row] = await db
        .update(schema.message)
        .set(set)
        .where(and(mine, eq(schema.message.id, id)))
        .returning();
      return row ?? null;
    },
    async deleteById(id: string): Promise<MessageRow | null> {
      const [row] = await db.delete(schema.message).where(and(mine, eq(schema.message.id, id))).returning();
      return row ?? null;
    },
  };
}
