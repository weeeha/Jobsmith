import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadDebriefEntry } from "@/lib/debrief/entry";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { DebriefPageHead } from "@/components/debrief/debrief-page-head";
import { QuickForm } from "@/components/debrief/quick-form";

export default async function NewDebriefPage(props: PageProps<"/jobs/[slug]/debrief/new">) {
  const user = await requireUser();
  const { slug } = await props.params;
  const searchParams = await props.searchParams;
  const stage = typeof searchParams.stage === "string" ? searchParams.stage : null;
  const s = scopedFor(user.id);
  const model = await loadDebriefEntry(s, slug, stage, new Date());
  if (!model) notFound();

  const stageLabel = model.stages.find((st) => st.id === model.stageId)?.label ?? DEBRIEF_COPY.block.debrief;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <DebriefPageHead
        slug={model.slug}
        roleTitle={model.roleTitle}
        companyName={model.companyName}
        title={DEBRIEF_COPY.entry.title(stageLabel)}
      />
      <QuickForm
        opportunityId={model.opportunityId}
        slug={model.slug}
        stages={model.stages}
        stageId={model.stageId}
        questions={model.questions}
      />
    </div>
  );
}
