import { and, asc, desc, eq, like, ne, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { ClosedReason, OpportunitySource, OpportunityStatus } from "@/lib/pipeline/values";

export type OpportunityRow = typeof schema.opportunity.$inferSelect;
export type OpportunityFields = Omit<
  typeof schema.opportunity.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export type BoardCard = {
  id: string;
  slug: string;
  roleTitle: string;
  companyName: string;
  fitScore: number | null;
  fitStatus: OpportunityRow["fitStatus"];
  // The facts the hard filters read, so the board can mark a failing job.
  location: string | null;
  workMode: OpportunityRow["workMode"];
  compMin: number | null;
  compMax: number | null;
  compCurrency: string | null;
  nextAction: string | null;
  nextActionAt: Date | null;
  updatedAt: Date;
  stage: { id: string; kind: StageKind; label: string; enteredAt: Date | null };
};
export type ClosedCard = {
  id: string;
  slug: string;
  roleTitle: string;
  companyName: string;
  closedReason: ClosedReason;
  closedAt: Date;
  closedStageLabel: string | null;
};
export type OpportunitySummary = {
  slug: string;
  roleTitle: string;
  companyName: string;
  companyId: string;
  status: OpportunityStatus;
  stage: { kind: StageKind; label: string };
  fitScore: number | null;
  nextAction: string | null;
  nextActionAt: Date | null;
  updatedAt: Date;
};

/** What a report needs to name and link a job it counted. */
export type ReportJobRow = { id: string; slug: string; roleTitle: string };

// Ids, dates, reasons and the source only: nothing a person wrote.
export type FunnelJobRow = {
  id: string;
  companyId: string;
  companyName: string;
  source: OpportunitySource;
  createdAt: Date;
  status: OpportunityStatus;
  closedReason: ClosedReason | null;
  closedAt: Date | null;
  closedStageId: string | null;
  currentStageId: string | null;
};

export function opportunityQueries(db: Db, userId: string) {
  return {
    async getById(id: string): Promise<OpportunityRow | null> {
      const [row] = await db
        .select()
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.id, id), eq(schema.opportunity.userId, userId)));
      return row ?? null;
    },
    async getBySlug(slug: string): Promise<OpportunityRow | null> {
      const [row] = await db
        .select()
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.slug, slug), eq(schema.opportunity.userId, userId)));
      return row ?? null;
    },
    // Only has locking effect when called on a transaction's own `tx`,
    // never on the top-level `db` — Scoped.transaction is what supplies that
    // `tx`, wrapped back into a Scoped so callers never see a raw
    // transaction handle.
    async lockById(id: string): Promise<OpportunityRow | null> {
      const [row] = await db
        .select()
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.id, id), eq(schema.opportunity.userId, userId)))
        .for("update");
      return row ?? null;
    },
    // Every row this user owns, active and closed, for "Export my data".
    async listAll(): Promise<OpportunityRow[]> {
      return db
        .select()
        .from(schema.opportunity)
        .where(eq(schema.opportunity.userId, userId))
        .orderBy(asc(schema.opportunity.createdAt));
    },
    // The slug and role title of every job this user owns, for the lists on a report page.
    async listForReports(): Promise<ReportJobRow[]> {
      return db
        .select({ id: schema.opportunity.id, slug: schema.opportunity.slug, roleTitle: schema.opportunity.roleTitle })
        .from(schema.opportunity)
        .where(eq(schema.opportunity.userId, userId));
    },
    // Every job this user owns, active and closed, for the Reports pages.
    async listForFunnel(): Promise<FunnelJobRow[]> {
      return db
        .select({
          id: schema.opportunity.id,
          companyId: schema.opportunity.companyId,
          companyName: schema.company.name,
          source: schema.opportunity.source,
          createdAt: schema.opportunity.createdAt,
          status: schema.opportunity.status,
          closedReason: schema.opportunity.closedReason,
          closedAt: schema.opportunity.closedAt,
          closedStageId: schema.opportunity.closedStageId,
          currentStageId: schema.opportunity.currentStageId,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .where(eq(schema.opportunity.userId, userId))
        .orderBy(asc(schema.opportunity.createdAt), asc(schema.opportunity.id));
    },
    async listBoard(): Promise<BoardCard[]> {
      const rows = await db
        .select({
          id: schema.opportunity.id,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          companyName: schema.company.name,
          fitScore: schema.opportunity.fitScore,
          fitStatus: schema.opportunity.fitStatus,
          location: schema.opportunity.location,
          workMode: schema.opportunity.workMode,
          compMin: schema.opportunity.compMin,
          compMax: schema.opportunity.compMax,
          compCurrency: schema.opportunity.compCurrency,
          nextAction: schema.opportunity.nextAction,
          nextActionAt: schema.opportunity.nextActionAt,
          updatedAt: schema.opportunity.updatedAt,
          stageId: schema.stage.id,
          stageKind: schema.stage.kind,
          stageLabel: schema.stage.label,
          stageEnteredAt: schema.stage.enteredAt,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .innerJoin(
          schema.stage,
          and(eq(schema.stage.userId, userId), eq(schema.stage.id, schema.opportunity.currentStageId)),
        )
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.status, "active")));

      return rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        roleTitle: r.roleTitle,
        companyName: r.companyName,
        fitScore: r.fitScore,
        fitStatus: r.fitStatus,
        location: r.location,
        workMode: r.workMode,
        compMin: r.compMin,
        compMax: r.compMax,
        compCurrency: r.compCurrency,
        nextAction: r.nextAction,
        nextActionAt: r.nextActionAt,
        updatedAt: r.updatedAt,
        stage: { id: r.stageId, kind: r.stageKind as StageKind, label: r.stageLabel, enteredAt: r.stageEnteredAt },
      }));
    },
    // Mirrors listBoard's own join (company through user_id, filtered to
    // this user's active rows), but returns just what dedupe hashing needs:
    // no stage join, since an active job's stage is irrelevant to matching.
    async listActiveForDedupe(): Promise<
      { id: string; slug: string; roleTitle: string; location: string | null; companyName: string; createdAt: Date }[]
    > {
      const rows = await db
        .select({
          id: schema.opportunity.id,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          location: schema.opportunity.location,
          companyName: schema.company.name,
          createdAt: schema.opportunity.createdAt,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.status, "active")))
        .orderBy(desc(schema.opportunity.createdAt));
      return rows;
    },
    // The same shape as listActiveForDedupe, for closed jobs (a role the user had before).
    async listClosedForDedupe(): Promise<
      { id: string; slug: string; roleTitle: string; location: string | null; companyName: string; createdAt: Date }[]
    > {
      return db
        .select({
          id: schema.opportunity.id,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          location: schema.opportunity.location,
          companyName: schema.company.name,
          createdAt: schema.opportunity.createdAt,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.status, "closed")))
        .orderBy(desc(schema.opportunity.createdAt));
    },
    // The active job whose source_url is this link, newest first.
    async findActiveBySourceUrl(url: string): Promise<{ id: string; slug: string } | null> {
      const [row] = await db
        .select({ id: schema.opportunity.id, slug: schema.opportunity.slug })
        .from(schema.opportunity)
        .where(
          and(
            eq(schema.opportunity.userId, userId),
            eq(schema.opportunity.status, "active"),
            eq(schema.opportunity.sourceUrl, url),
          ),
        )
        .orderBy(desc(schema.opportunity.createdAt))
        .limit(1);
      return row ?? null;
    },
    // Active jobs that carry a link, for matching a batch of items without a query each.
    async listActiveSourceUrls(): Promise<{ id: string; slug: string; sourceUrl: string }[]> {
      const rows = await db
        .select({ id: schema.opportunity.id, slug: schema.opportunity.slug, sourceUrl: schema.opportunity.sourceUrl })
        .from(schema.opportunity)
        .where(
          and(
            eq(schema.opportunity.userId, userId),
            eq(schema.opportunity.status, "active"),
            sql`${schema.opportunity.sourceUrl} is not null`,
          ),
        )
        .orderBy(desc(schema.opportunity.createdAt));
      return rows.flatMap((r) => (r.sourceUrl ? [{ id: r.id, slug: r.slug, sourceUrl: r.sourceUrl }] : []));
    },
    async listClosed(): Promise<ClosedCard[]> {
      const rows = await db
        .select({
          id: schema.opportunity.id,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          companyName: schema.company.name,
          closedReason: schema.opportunity.closedReason,
          closedAt: schema.opportunity.closedAt,
          closedStageLabel: schema.stage.label,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .leftJoin(
          schema.stage,
          and(eq(schema.stage.userId, userId), eq(schema.stage.id, schema.opportunity.closedStageId)),
        )
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.status, "closed")))
        .orderBy(desc(schema.opportunity.closedAt));

      return rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        roleTitle: r.roleTitle,
        companyName: r.companyName,
        // Safe: opportunity_closed_consistency guarantees these are
        // non-null whenever status = 'closed', which this query already filters on.
        closedReason: r.closedReason as ClosedReason,
        closedAt: r.closedAt as Date,
        closedStageLabel: r.closedStageLabel,
      }));
    },
    // Every caller in this milestone passes a `prefix` already produced by
    // `baseSlug`: ASCII kebab-case, so it can never itself contain a `%` or
    // `_` wildcard character and needs no separate escaping step.
    // Drizzle's `like` binds `${prefix}%` as one parameter rather than
    // string-concatenating it into raw SQL.
    async listSlugsWithPrefix(prefix: string): Promise<string[]> {
      const rows = await db
        .select({ slug: schema.opportunity.slug })
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.userId, userId), like(schema.opportunity.slug, `${prefix}%`)));
      return rows.map((r) => r.slug);
    },
    // A plain equality on the lowercased column, not a pattern match: `ilike`
    // would treat `%`/`_` in a stored role as wildcards (e.g. "UX-UI
    // Designer" over-matching a lookup for "UX_UI Designer"). Multiple
    // historical (closed) opportunities can share a company and role
    // (re-applying a year later, spec 5.5); this returns only the most
    // recent match and leaves checking its `status` to `createOpportunity`.
    async findByCompanyAndRole(companyId: string, roleTitle: string): Promise<OpportunityRow | null> {
      const [row] = await db
        .select()
        .from(schema.opportunity)
        .where(
          and(
            eq(schema.opportunity.companyId, companyId),
            eq(schema.opportunity.userId, userId),
            sql`lower(${schema.opportunity.roleTitle}) = ${roleTitle.trim().toLowerCase()}`,
          ),
        )
        .orderBy(desc(schema.opportunity.createdAt))
        .limit(1);
      return row ?? null;
    },
    // Every job at a company, locked in id order: the first lock a company merge takes.
    async lockAllForCompany(companyId: string): Promise<OpportunityRow[]> {
      return db
        .select()
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.companyId, companyId)))
        .orderBy(asc(schema.opportunity.id))
        .for("update");
    },
    async listByCompany(companyId: string): Promise<OpportunityRow[]> {
      return db
        .select()
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.companyId, companyId)))
        .orderBy(asc(schema.opportunity.id));
    },
    async listSlugsForCompany(companyId: string): Promise<string[]> {
      const rows = await db
        .select({ slug: schema.opportunity.slug })
        .from(schema.opportunity)
        .where(and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.companyId, companyId)));
      return rows.map((r) => r.slug);
    },
    async listSummaries(status: "active" | "closed" | "all"): Promise<OpportunitySummary[]> {
      const rows = await db
        .select({
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          companyName: schema.company.name,
          companyId: schema.opportunity.companyId,
          status: schema.opportunity.status,
          stageKind: schema.stage.kind,
          stageLabel: schema.stage.label,
          fitScore: schema.opportunity.fitScore,
          nextAction: schema.opportunity.nextAction,
          nextActionAt: schema.opportunity.nextActionAt,
          updatedAt: schema.opportunity.updatedAt,
        })
        .from(schema.opportunity)
        .innerJoin(
          schema.company,
          and(eq(schema.company.userId, userId), eq(schema.company.id, schema.opportunity.companyId)),
        )
        .innerJoin(
          schema.stage,
          and(eq(schema.stage.userId, userId), eq(schema.stage.id, schema.opportunity.currentStageId)),
        )
        .where(
          and(eq(schema.opportunity.userId, userId), status === "all" ? undefined : eq(schema.opportunity.status, status)),
        )
        .orderBy(asc(schema.company.name), asc(schema.opportunity.roleTitle));

      return rows.map((r) => ({
        slug: r.slug,
        roleTitle: r.roleTitle,
        companyName: r.companyName,
        companyId: r.companyId,
        status: r.status,
        stage: { kind: r.stageKind as StageKind, label: r.stageLabel },
        fitScore: r.fitScore,
        nextAction: r.nextAction,
        nextActionAt: r.nextActionAt,
        updatedAt: r.updatedAt,
      }));
    },
    async insert(values: OpportunityFields): Promise<OpportunityRow> {
      const fields = stripScopedKeys(values);
      const [row] = await db
        .insert(schema.opportunity)
        .values({ ...fields, userId })
        .returning();
      return row;
    },
    // Moves a job to `failed` or `none` only while it is still `pending`. Two
    // scoring runs can overlap, and a run that ends badly must not overwrite
    // the `done` a newer run already stored. Returns false when nothing changed.
    async settleFitStatusIfPending(id: string, status: "failed" | "none"): Promise<boolean> {
      const rows = await db
        .update(schema.opportunity)
        .set({ fitStatus: status, updatedAt: new Date() })
        .where(
          and(
            eq(schema.opportunity.id, id),
            eq(schema.opportunity.userId, userId),
            eq(schema.opportunity.fitStatus, "pending"),
          ),
        )
        .returning({ id: schema.opportunity.id });
      return rows.length > 0;
    },
    // Copies a score onto a job that has none done; a done score is never overwritten.
    async adoptFitIfNotDone(id: string, values: { fitScore: number; fit: unknown }): Promise<boolean> {
      const rows = await db
        .update(schema.opportunity)
        .set({ fitStatus: "done", fitScore: values.fitScore, fit: values.fit, updatedAt: new Date() })
        .where(
          and(
            eq(schema.opportunity.id, id),
            eq(schema.opportunity.userId, userId),
            ne(schema.opportunity.fitStatus, "done"),
          ),
        )
        .returning({ id: schema.opportunity.id });
      return rows.length > 0;
    },
    // Picking a style is not an edit of the job: updatedAt is the board's
    // tie-breaker, so it stays where it was.
    async setIllustrationStyle(id: string, style: OpportunityRow["illustrationStyle"]): Promise<boolean> {
      const rows = await db
        .update(schema.opportunity)
        .set({ illustrationStyle: style })
        .where(and(eq(schema.opportunity.id, id), eq(schema.opportunity.userId, userId)))
        .returning({ id: schema.opportunity.id });
      return rows.length > 0;
    },
    async update(id: string, values: Partial<OpportunityFields>): Promise<OpportunityRow | null> {
      const fields = stripScopedKeys(values);
      const [row] = await db
        .update(schema.opportunity)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(schema.opportunity.id, id), eq(schema.opportunity.userId, userId)))
        .returning();
      return row ?? null;
    },
  };
}
