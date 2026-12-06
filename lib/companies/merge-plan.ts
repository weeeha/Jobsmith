import type { CompanyAliasRow, CompanyRow, OpportunityRow, PersonRow } from "@/lib/db/scoped";

// The merge planner: pure, so the dialog's preview and the transaction that
// writes the merge (lib/companies/merge.ts) are computed by the same code and
// cannot disagree.

export type FeedFacts = { sourceHasSource: boolean; targetHasSource: boolean; itemsToMove: number }; // counts only; the port fills it

export type MergePlanInput = {
  source: CompanyRow;
  target: CompanyRow;
  sourceJobs: Pick<OpportunityRow, "id" | "slug" | "roleTitle" | "location">[];
  sourcePeople: PersonRow[];
  targetPeople: PersonRow[];
  sourceDocuments: { key: string }[];
  targetDocumentKeys: string[];
  sourceAliases: CompanyAliasRow[];
  targetAliasKeys: string[];
  feed: FeedFacts;
};

export type PersonCombine = {
  sourcePersonId: string;
  targetPersonId: string;
  fill: { title?: string; linkedinUrl?: string; email?: string };
  notesAppend: string | null;
};

export type MergeFields = Partial<
  Pick<CompanyRow, "domain" | "careersUrl" | "size" | "industry" | "hq" | "summary" | "logoAssetId" | "atsKind" | "atsOrg" | "atsRegion" | "notesMd" | "reviewSummaryMd" | "reviewRating" | "reviewSource" | "reviewCheckedAt">
>;

export type MergePlan = {
  jobIds: string[];
  peopleMoves: string[]; // source person ids that move as they are
  peopleCombines: PersonCombine[];
  documentMoves: { key: string; toKey: string }[]; // toKey equals key when it does not collide
  fields: MergeFields; // values for the target; atsKind, atsOrg and atsRegion move as one unit
  aliasesToAdd: { name: string; nameKey: string }[];
  feed: "none" | "move_source" | "keep_target_source";
  preview: { jobs: number; people: number; combined: number; documents: number; renamed: { from: string; to: string }[]; sentence: string };
};

const KEY_LIMIT = 100;

function normalizeName(name: string): string {
  return name.normalize("NFKC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}

function blank(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === "";
}

// Equal, or one side empty.
function compatible(a: string | null, b: string | null): boolean {
  if (blank(a) || blank(b)) return true;
  return a!.trim().toLowerCase() === b!.trim().toLowerCase();
}

/** "<base>-2", the first free number, with the base cut so the key stays within 100 characters. */
export function renameKey(base: string, taken: ReadonlySet<string>): string {
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, KEY_LIMIT - suffix.length).replace(/-+$/g, "")}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function previewSentence(p: {
  targetName: string;
  sourceName: string;
  jobs: number;
  people: number;
  combined: number;
  documents: number;
  renamed: { from: string; to: string }[];
  feedItems: number;
}): string {
  const parts: string[] = [];
  if (p.jobs > 0) parts.push(count(p.jobs, "job", "jobs"));
  if (p.people > 0) {
    const combined = p.combined > 0 ? ` (${p.combined} matches someone already at ${p.targetName} and is combined)` : "";
    parts.push(`${count(p.people, "person", "people")}${combined}`);
  }
  if (p.documents > 0) {
    const renamed =
      p.renamed.length > 0 ? ` (${p.renamed.length} renamed ${p.renamed.map((r) => r.to).join(", ")})` : "";
    parts.push(`${count(p.documents, "research document", "research documents")}${renamed}`);
  }
  const moves = parts.length > 0 ? `Moves ${joinAnd(parts)}.` : "Moves nothing.";
  const feed = p.feedItems > 0 ? ` Its ${p.feedItems} tracked roles move too.` : "";
  return `${moves} ${p.sourceName} becomes an alias.${feed}`;
}

function planPeople(source: PersonRow[], target: PersonRow[]): { moves: string[]; combines: PersonCombine[] } {
  const moves: string[] = [];
  const combines: PersonCombine[] = [];
  for (const person of source) {
    const match = target.find(
      (t) =>
        normalizeName(t.name) === normalizeName(person.name) &&
        compatible(t.linkedinUrl, person.linkedinUrl) &&
        compatible(t.email, person.email),
    );
    if (!match) {
      moves.push(person.id);
      continue;
    }
    const fill: PersonCombine["fill"] = {};
    if (blank(match.title) && !blank(person.title)) fill.title = person.title!;
    if (blank(match.linkedinUrl) && !blank(person.linkedinUrl)) fill.linkedinUrl = person.linkedinUrl!;
    if (blank(match.email) && !blank(person.email)) fill.email = person.email!;
    combines.push({
      sourcePersonId: person.id,
      targetPersonId: match.id,
      fill,
      notesAppend: blank(person.notesMd) ? null : person.notesMd!,
    });
  }
  return { moves, combines };
}

function planDocuments(source: { key: string }[], targetKeys: string[]): { key: string; toKey: string }[] {
  const targetSet = new Set(targetKeys);
  // Every key that ends up on the target: its own, plus the source keys that move unchanged.
  const taken = new Set([...targetKeys, ...source.map((d) => d.key).filter((k) => !targetSet.has(k))]);
  return source.map((doc) => {
    if (!targetSet.has(doc.key)) return { key: doc.key, toKey: doc.key };
    const toKey = renameKey(doc.key, taken);
    taken.add(toKey);
    return { key: doc.key, toKey };
  });
}

function planFields(source: CompanyRow, target: CompanyRow, feed: MergePlan["feed"]): MergeFields {
  const fields: MergeFields = {};
  for (const key of ["domain", "careersUrl", "size", "industry", "hq", "summary"] as const) {
    if (blank(target[key]) && !blank(source[key])) fields[key] = source[key];
  }
  // The logo moves only onto a company without one; otherwise the target keeps its own.
  if (!target.logoAssetId && source.logoAssetId) fields.logoAssetId = source.logoAssetId;
  if (feed === "move_source") {
    // The source's tracking moves to the target, and Feed's scanner reads the
    // board from the company row, so the tracked link moves with it as one unit.
    fields.careersUrl = source.careersUrl;
    fields.atsKind = source.atsKind;
    fields.atsOrg = source.atsOrg;
    fields.atsRegion = source.atsRegion;
  } else if (!target.atsKind && source.atsKind) {
    fields.atsKind = source.atsKind;
    fields.atsOrg = source.atsOrg;
    fields.atsRegion = source.atsRegion;
  }
  // A review summary moves as one unit (text, rating, source, date) onto a
  // company without one; otherwise the target keeps its own.
  if (blank(target.reviewSummaryMd) && !blank(source.reviewSummaryMd)) {
    fields.reviewSummaryMd = source.reviewSummaryMd;
    fields.reviewRating = source.reviewRating;
    fields.reviewSource = source.reviewSource;
    fields.reviewCheckedAt = source.reviewCheckedAt;
  }
  if (!blank(source.notesMd)) {
    const block = `From ${source.name}:\n\n${source.notesMd!.trim()}`;
    fields.notesMd = blank(target.notesMd) ? block : `${target.notesMd!.trimEnd()}\n\n${block}`;
  }
  return fields;
}

function planAliases(input: MergePlanInput): { name: string; nameKey: string }[] {
  const skip = new Set([input.target.nameKey, ...input.targetAliasKeys]);
  const out: { name: string; nameKey: string }[] = [];
  for (const candidate of [{ name: input.source.name, nameKey: input.source.nameKey }, ...input.sourceAliases]) {
    if (skip.has(candidate.nameKey)) continue;
    skip.add(candidate.nameKey);
    out.push({ name: candidate.name, nameKey: candidate.nameKey });
  }
  return out;
}

export function planMerge(input: MergePlanInput): MergePlan {
  const people = planPeople(input.sourcePeople, input.targetPeople);
  const documentMoves = planDocuments(input.sourceDocuments, input.targetDocumentKeys);
  const renamed = documentMoves.filter((d) => d.toKey !== d.key).map((d) => ({ from: d.key, to: d.toKey }));
  const feed: MergePlan["feed"] = input.feed.sourceHasSource
    ? input.feed.targetHasSource
      ? "keep_target_source"
      : "move_source"
    : "none";
  const fields = planFields(input.source, input.target, feed);
  const counts = {
    jobs: input.sourceJobs.length,
    people: input.sourcePeople.length,
    combined: people.combines.length,
    documents: input.sourceDocuments.length,
    renamed,
  };
  return {
    jobIds: input.sourceJobs.map((j) => j.id),
    peopleMoves: people.moves,
    peopleCombines: people.combines,
    documentMoves,
    fields,
    aliasesToAdd: planAliases(input),
    feed,
    preview: {
      ...counts,
      sentence: previewSentence({
        ...counts,
        targetName: input.target.name,
        sourceName: input.source.name,
        feedItems: input.feed.itemsToMove,
      }),
    },
  };
}
