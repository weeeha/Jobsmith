import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { bankQuestionsFor, offeredStages } from "@/lib/debrief/entry";
import type { AskedPayload, OutcomePayload } from "@/lib/debrief/payload";
import { loadReview } from "@/lib/debrief/review";
import { SUGGESTION_KINDS } from "@/lib/debrief/values";
import { effectivePayload, rowModel, type ViewContext } from "@/lib/debrief/view";
import { DebriefPageHead } from "@/components/debrief/debrief-page-head";
import { DeleteDebriefButton, ReviewScreen, type ReviewGroup } from "@/components/debrief/review-screen";

const R = DEBRIEF_COPY.review;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Due dates are calendar days, so they format the same on server and client.
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function DebriefReviewPage(props: PageProps<"/jobs/[slug]/debrief/[id]">) {
  const user = await requireUser();
  const { slug, id } = await props.params;
  if (!UUID.test(id)) notFound();
  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getBySlug(slug);
  if (!opportunity) notFound();
  const loaded = await loadReview(s, opportunity.id, id);
  if (!loaded.ok) notFound();
  const review = loaded.data;

  const company = await s.company.getById(opportunity.companyId);
  const stageRows = await s.stage.listForOpportunity(opportunity.id);
  const { questions, banks } = await bankQuestionsFor(s, opportunity.id);
  const latest = await s.artifact.getLatest({ opportunityId: opportunity.id }, review.debrief.artifactKey);

  const stageLabels: Record<string, string> = {};
  for (const st of stageRows) stageLabels[st.kind] ??= st.label;
  const bankTitles = Object.fromEntries(banks.map((b) => [b.key, b.title]));
  const askedRows = review.groups.asked;
  const proposedBank = askedRows
    .map((r) => effectivePayload<AskedPayload>(r).newQuestion?.bankKey)
    .find((k): k is string => typeof k === "string");
  const nextBank = proposedBank ? { key: proposedBank, title: bankTitles[proposedBank] ?? proposedBank } : null;

  const ctx: ViewContext & { stageLabel: string } = {
    bankTitles,
    stageLabels,
    nextBank,
    formatDate: (day) => dayFormat.format(new Date(`${day}T00:00:00Z`)),
    stageLabel: review.stage?.label ?? DEBRIEF_COPY.block.debrief,
  };

  const groups: ReviewGroup[] = SUGGESTION_KINDS.filter((kind) => review.groups[kind].length > 0).map((kind) => ({
    kind,
    title: R.groups[kind],
    help: kind === "asked" ? R.groupHelp.asked(ctx.stageLabel) : R.groupHelp[kind],
    rows: review.groups[kind].map((view) => ({ view, model: rowModel(view, ctx) })),
  }));

  const outcome = review.groups.outcome[0];
  const rating = outcome ? effectivePayload<OutcomePayload>(outcome).rating : null;
  const ratingLine =
    rating !== null ? R.ratingOf(rating, DEBRIEF_COPY.entry.ratings[rating - 1].split(" ").slice(1).join(" ")) : null;

  const version = review.rows.at(-1)?.artifactVersion ?? latest?.version ?? 1;
  const seen = new Set<string>();
  const moveTargets = stageRows
    .filter((st) => (seen.has(st.kind) ? false : (seen.add(st.kind), true)))
    .map((st) => ({ kind: st.kind, label: st.label }));

  const title = DEBRIEF_COPY.entry.title(review.stage?.label ?? DEBRIEF_COPY.block.debrief);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <DebriefPageHead
        slug={opportunity.slug}
        roleTitle={opportunity.roleTitle}
        companyName={company?.name ?? ""}
        title={title}
        actions={<DeleteDebriefButton debriefId={review.debrief.id} />}
      />
      <ReviewScreen
        debriefId={review.debrief.id}
        slug={opportunity.slug}
        stage={review.stage ? { id: review.stage.id, label: review.stage.label } : null}
        stageOptions={offeredStages(stageRows).map((st) => ({ id: st.id, label: st.label }))}
        occurredAt={review.debrief.occurredAt.toISOString()}
        ratingLine={ratingLine}
        sourceLabel={review.source}
        documentLabel={R.documentVersion(review.documentTitle, version)}
        groups={groups}
        editCtx={{ questions, banks, moveTargets, defaultBankKey: nextBank?.key ?? null }}
        stageLabels={stageLabels}
        note={groups.length === 0 ? (latest?.bodyMd ?? null) : null}
      />
    </div>
  );
}
