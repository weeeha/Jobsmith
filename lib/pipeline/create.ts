import { DrizzleQueryError } from "drizzle-orm";
import type { OpportunityRow, Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { companyNameKey } from "@/lib/companies/name-key";
import { baseSlug, uniqueSlug } from "@/lib/pipeline/slug";
import { defaultStages } from "@/lib/pipeline/rules";
import { getActivePack } from "@/lib/packs/active";
import { packRef } from "@/lib/packs/schema";
import { vocabularyOf } from "@/lib/packs/vocabulary";
import { createOpportunitySchema } from "@/lib/pipeline/create-schema";
import { dedupeHash } from "@/lib/intake/dedupe";
import { resolveCompany } from "@/lib/companies/match";
import { findActiveDuplicate } from "@/lib/pipeline/duplicates";
import type { WorkMode, OpportunitySource, AtsRegion } from "@/lib/pipeline/values";
import type { AtsVendor } from "@/lib/intake/values";

export type CreateOpportunityInput = {
  companyName: string;
  roleTitle: string;
  location?: string;
  workMode?: WorkMode;
  sourceUrl?: string;
  postingText?: string;
  compMin?: number;
  compMax?: number;
  compCurrency?: string;
  compNote?: string;
  myAsk?: string;
  source?: OpportunitySource;
  needsReview?: boolean;
  ats?: { kind: AtsVendor; org: string; region: AtsRegion };
  // Extra keys for the `created` event's meta (Feed adds `via` and `sourceKind`).
  eventMeta?: Record<string, unknown>;
};

// The slug handed to insert() below is allocated from a pre-commit read
// (listSlugsWithPrefix), so two concurrent creates can compute the same
// slug; the loser's insert then violates this constraint instead of the
// findByCompanyAndRole check above catching it. node-postgres (prod) and
// PGlite (tests) both speak the Postgres wire protocol, so either surfaces
// the same way: drizzle-orm wraps the driver's error in a DrizzleQueryError,
// with the original Postgres error (code 23505 = unique_violation, plus
// which named constraint fired) on `.cause`. Verified empirically against
// PGlite in this repo (see the task-4 fix report).
const SLUG_UNIQUE_CONSTRAINT = "opportunity_user_slug_unique";

function isSlugCollision(err: unknown): boolean {
  if (!(err instanceof DrizzleQueryError)) return false;
  const cause = err.cause as { code?: string; constraint?: string } | undefined;
  return cause?.code === "23505" && cause?.constraint === SLUG_UNIQUE_CONSTRAINT;
}

export async function createOpportunity(
  s: Scoped,
  input: CreateOpportunityInput,
  now?: Date,
  options?: { allowDuplicate?: boolean },
): Promise<Result<{ id: string; slug: string }, "invalid" | "duplicate">> {
  const parsed = createOpportunitySchema.safeParse(input);
  if (!parsed.success) {
    return fail("invalid", parsed.error.issues[0]?.message ?? "That is not valid.");
  }

  const resolvedNow = now ?? new Date();
  const key = companyNameKey(input.companyName);

  return s.transaction(async (tx) => {
    // Name key first, then an alias (a renamed or merged company's old name).
    let company = (await resolveCompany(tx, input.companyName))?.company ?? null;
    if (!company) {
      company = await tx.company.insert({
        name: input.companyName.trim(),
        nameKey: key,
        tracked: false,
        ...(input.ats ? { atsKind: input.ats.kind, atsOrg: input.ats.org, atsRegion: input.ats.region } : {}),
      });
    } else if (input.ats && !company.atsKind) {
      // An ATS link tags the company only when it does not already
      // carry one - an earlier ATS or a manual edit is never overwritten.
      company = (await tx.company.update(company.id, { atsKind: input.ats.kind, atsOrg: input.ats.org, atsRegion: input.ats.region })) ?? company;
    }

    if (!options?.allowDuplicate) {
      const duplicate = await findActiveDuplicate(tx, {
        companyName: company.name,
        roleTitle: input.roleTitle,
        location: input.location,
      });
      if (duplicate) {
        return fail("duplicate", "You already have an active job for this company and role.");
      }
    }

    // Hashed with the company's own name, so a job added under an alias
    // dedupes against the jobs already at that company.
    const hash = dedupeHash({ companyName: company.name, roleTitle: input.roleTitle, location: input.location });

    const base = baseSlug(company.name, input.roleTitle.trim());
    const taken = await tx.opportunity.listSlugsWithPrefix(base);
    const slug = uniqueSlug(base, taken);

    let opportunity: OpportunityRow;
    try {
      opportunity = await tx.opportunity.insert({
        companyId: company.id,
        slug,
        roleTitle: input.roleTitle.trim(),
        location: input.location?.trim(),
        workMode: input.workMode,
        source: input.source ?? "manual",
        sourceUrl: input.sourceUrl,
        postingMd: input.postingText ?? null,
        postingCapturedAt: input.postingText ? resolvedNow : null,
        compMin: input.compMin,
        compMax: input.compMax,
        compCurrency: input.compCurrency?.trim(),
        compNote: input.compNote,
        myAsk: input.myAsk,
        needsReview: input.needsReview ?? false,
        dedupeHash: hash,
        currentStageId: null,
      });
    } catch (err) {
      if (isSlugCollision(err)) {
        return fail("duplicate", "You already have an active job for this company and role.");
      }
      throw err;
    }

    const active = await getActivePack(tx);
    const drafts = defaultStages(vocabularyOf(active.pack));
    const stageRows = await tx.stage.insertMany(
      drafts.map((d, i) => ({ opportunityId: opportunity.id, kind: d.kind, label: d.label, position: i })),
    );

    const savedStage = stageRows.find((r) => r.kind === "saved")!;
    await tx.stage.update(savedStage.id, { enteredAt: resolvedNow });
    await tx.opportunity.update(opportunity.id, { currentStageId: savedStage.id });
    await tx.event.insert({
      opportunityId: opportunity.id,
      kind: "created",
      occurredAt: resolvedNow,
      meta: { ...(input.eventMeta ?? {}), pack: packRef(active.pack) },
    });

    return ok({ id: opportunity.id, slug: opportunity.slug });
  });
}
