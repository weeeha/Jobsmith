import type { CompanyRow, Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { dedupeHash } from "@/lib/intake/dedupe";
import { planMerge, type FeedFacts, type MergePlan, type MergePlanInput } from "@/lib/companies/merge-plan";
import { logMerge } from "@/lib/companies/merge-log";
import { feedMergePort } from "@/lib/companies/merge-feed";

/** Feed's side of a merge, reached only through Feed's own writers (lib/companies/merge-feed.ts). */
export interface FeedMergePort {
  inspect(tx: Scoped, sourceId: string, targetId: string): Promise<FeedFacts>;
  apply(tx: Scoped, plan: MergePlan["feed"], ids: { sourceId: string; targetId: string }): Promise<{ movedItems: number }>;
}

/** Every company has no feed rows. Used in tests; the default is the feed port. */
export const NO_FEED: FeedMergePort = {
  async inspect() {
    return { sourceHasSource: false, targetHasSource: false, itemsToMove: 0 };
  },
  async apply() {
    return { movedItems: 0 };
  },
};

export type MergeCounts = { jobs: number; people: number; combinedPeople: number; documents: number; feedItems: number };

/** "table.column" of every foreign key to company that this file moves. The feed port declares Feed's. */
export const MERGE_HANDLED_REFERENCES: readonly string[] = [
  "opportunity.company_id",
  "person.company_id",
  "artifact.company_id",
  "company_alias.company_id",
];

type Ids = { sourceId: string; targetId: string };

async function loadInput(tx: Scoped, source: CompanyRow, target: CompanyRow, port: FeedMergePort): Promise<MergePlanInput> {
  const [sourceJobs, sourcePeople, targetPeople, sourceKeys, targetDocumentKeys, sourceAliases, targetAliases, feed] = await Promise.all([
    tx.opportunity.listByCompany(source.id),
    tx.person.listForCompany(source.id),
    tx.person.listForCompany(target.id),
    tx.artifact.listKeys({ companyId: source.id }),
    tx.artifact.listKeys({ companyId: target.id }),
    tx.companyAlias.listForCompany(source.id),
    tx.companyAlias.listForCompany(target.id),
    port.inspect(tx, source.id, target.id),
  ]);
  return {
    source,
    target,
    sourceJobs,
    sourcePeople,
    targetPeople,
    sourceDocuments: [...sourceKeys].sort().map((key) => ({ key })),
    targetDocumentKeys,
    sourceAliases,
    targetAliasKeys: targetAliases.map((a) => a.nameKey),
    feed,
  };
}

function countsOf(plan: MergePlan, feedItems: number): MergeCounts {
  return {
    jobs: plan.preview.jobs,
    people: plan.preview.people,
    combinedPeople: plan.preview.combined,
    documents: plan.preview.documents,
    feedItems,
  };
}

export async function previewMerge(
  s: Scoped,
  ids: Ids,
  port: FeedMergePort = feedMergePort,
): Promise<Result<{ sentence: string; counts: MergeCounts; targetName: string; sourceName: string }, "not_found" | "same_company">> {
  if (ids.sourceId === ids.targetId) return fail("same_company", "Pick a different company to merge into.");
  const [source, target] = await Promise.all([s.company.getById(ids.sourceId), s.company.getById(ids.targetId)]);
  if (!source || !target) return fail("not_found", "This company no longer exists.");
  const input = await loadInput(s, source, target, port);
  const plan = planMerge(input);
  return ok({ sentence: plan.preview.sentence, counts: countsOf(plan, input.feed.itemsToMove), targetName: target.name, sourceName: source.name });
}

async function movePeople(tx: Scoped, plan: MergePlan, targetId: string): Promise<void> {
  for (const personId of plan.peopleMoves) {
    await tx.person.update(personId, { companyId: targetId });
  }
  for (const combine of plan.peopleCombines) {
    const target = await tx.person.getById(combine.targetPersonId);
    if (!target) continue;
    const notes =
      combine.notesAppend === null ? undefined : target.notesMd?.trim() ? `${target.notesMd.trimEnd()}\n\n${combine.notesAppend}` : combine.notesAppend;
    // Fill only what is still blank on the target as it is now: an earlier
    // combine into the same person may already have filled it.
    const fill: typeof combine.fill = {};
    for (const key of ["title", "linkedinUrl", "email"] as const) {
      const value = combine.fill[key];
      if (value !== undefined && !target[key]?.trim()) fill[key] = value;
    }
    await tx.person.update(target.id, { ...fill, ...(notes === undefined ? {} : { notesMd: notes }) });

    // Repoint the source person's job links; where the target person is already
    // on that job, the target's link and role stay and the source link goes.
    const links = await tx.opportunityPerson.listForPersonIds([combine.sourcePersonId, combine.targetPersonId]);
    const targetJobs = new Set(links.filter((l) => l.personId === combine.targetPersonId).map((l) => l.opportunityId));
    for (const link of links.filter((l) => l.personId === combine.sourcePersonId)) {
      if (targetJobs.has(link.opportunityId)) {
        await tx.opportunityPerson.unlink(link.id);
      } else {
        await tx.opportunityPerson.update(link.id, { personId: combine.targetPersonId });
        targetJobs.add(link.opportunityId);
      }
    }
    await tx.person.deleteById(combine.sourcePersonId);
  }
}

async function moveAliases(tx: Scoped, plan: MergePlan, source: CompanyRow, target: CompanyRow): Promise<void> {
  // Existing aliases keep their rows; the source's own name joins them. An alias
  // whose key the target already owns (its name or an alias) is dropped.
  await tx.companyAlias.reassign(source.id, target.id, source.id);
  const kept = new Set(plan.aliasesToAdd.map((a) => a.nameKey));
  for (const alias of await tx.companyAlias.listForCompany(target.id)) {
    if (alias.mergedCompanyId === source.id && !kept.has(alias.nameKey)) await tx.companyAlias.deleteById(alias.id);
  }
  if (kept.has(source.nameKey)) {
    await tx.companyAlias.insert({ companyId: target.id, name: source.name, nameKey: source.nameKey, source: "merge", mergedCompanyId: source.id });
  }
}

/**
 * Merges the source company into the target in one transaction. Lock order
 * matches every other writer: the source's jobs by id, then both company rows
 * by id. A merge has no undo; the aliases and the events are its record.
 */
export async function mergeCompanies(
  s: Scoped,
  ids: Ids,
  options?: { port?: FeedMergePort; now?: Date; requestId?: string },
): Promise<Result<{ counts: MergeCounts; renamed: { from: string; to: string }[]; targetId: string }, "not_found" | "same_company">> {
  if (ids.sourceId === ids.targetId) return fail("same_company", "Pick a different company to merge into.");
  const port = options?.port ?? feedMergePort;
  const now = options?.now ?? new Date();

  const result = await s.transaction(async (tx) => {
    await tx.opportunity.lockAllForCompany(ids.sourceId);
    const locked = new Map<string, CompanyRow | null>();
    for (const id of [ids.sourceId, ids.targetId].sort()) locked.set(id, await tx.company.lockById(id));
    const source = locked.get(ids.sourceId);
    const target = locked.get(ids.targetId);
    if (!source || !target) return fail("not_found", "This company no longer exists.");

    const input = await loadInput(tx, source, target, port);
    const plan = planMerge(input);
    const renamed = plan.preview.renamed;

    for (const job of input.sourceJobs) {
      await tx.opportunity.update(job.id, {
        companyId: target.id,
        dedupeHash: dedupeHash({ companyName: target.name, roleTitle: job.roleTitle, location: job.location }),
      });
    }
    await movePeople(tx, plan, target.id);
    for (const move of plan.documentMoves) {
      await tx.artifact.moveCompanyDocument(source.id, move.key, target.id, move.toKey);
    }
    const { movedItems } = await port.apply(tx, plan.feed, ids);
    if (Object.keys(plan.fields).length > 0) await tx.company.update(target.id, plan.fields);
    await moveAliases(tx, plan, source, target);

    const meta = {
      fromCompanyId: source.id,
      fromName: source.name,
      toCompanyId: target.id,
      toName: target.name,
      counts: { jobs: plan.preview.jobs, people: plan.preview.people, documents: plan.preview.documents },
      renamedKeys: renamed,
    };
    for (const job of input.sourceJobs) {
      await tx.event.insert({ opportunityId: job.id, kind: "company_merged", occurredAt: now, meta });
    }
    await tx.company.deleteById(source.id);
    // A source logo the target did not take would sit unused: its row goes
    // (so it no longer counts against storage); the object stays under the
    // user's prefix until account deletion, like any other leftover object.
    if (source.logoAssetId && plan.fields.logoAssetId !== source.logoAssetId) await tx.asset.delete(source.logoAssetId);
    return ok({ counts: countsOf(plan, movedItems), renamed, targetId: target.id });
  });

  if (result.ok) logMerge(options?.requestId ?? "none", ids, result.data.counts);
  return result;
}
