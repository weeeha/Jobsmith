import { after } from "next/server";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { userHash } from "@/lib/storage/keys";
import { scopedFor } from "@/lib/db/scoped";
import { getJobView } from "@/lib/pipeline/read";
import { toOpportunityState, stageControlsFor } from "@/lib/pipeline/stage-controls";
import { parseDocRef } from "@/lib/artifacts/tabs";
import { JobHeader } from "@/components/job/job-header";
import { CopyForClaude } from "@/components/job/copy-for-claude";
import { StageStepper } from "@/components/job/stage-stepper";
import { NextActionBar } from "@/components/job/next-action-bar";
import { JobTabs } from "@/components/job/job-tabs";
import { resolveJobTab } from "@/lib/job/tabs";
import { TabOverview } from "@/components/job/tab-overview";
import { TabResearch } from "@/components/job/tab-research";
import { TabPeople } from "@/components/job/tab-people";
import { TabDocuments } from "@/components/job/tab-documents";
import { TabCommunications } from "@/components/job/tab-communications";
import { TabTimeline } from "@/components/job/tab-timeline";
import { TabPrep } from "@/components/job/tab-prep";
import { getActivePack } from "@/lib/packs/active";
import { vocabularyOf } from "@/lib/packs/vocabulary";
import { getAiDriver } from "@/lib/ai";
import { fitCardModel } from "@/lib/fit/card";
import { loadFitProfile } from "@/lib/fit/profile";
import { illustrateDeps } from "@/lib/illustrate/deps";
import { loadJobIllustration } from "@/lib/illustrate/page-load";
import { getBalance, totalCredits } from "@/lib/credits/balance";
import { TASK_COSTS } from "@/lib/credits/costs";

// Sets the timeout of this page's own server actions (the Next 16 docs on
// page-level maxDuration). Scoring a job from the fit card awaits one model
// call of up to 20 seconds, past the framework's default. 300 seconds also
// covers a document write: it runs inside after() on a server action from this
// page, and after() runs within the route's configured maximum, while a question
// bank can take four minutes.
export const maxDuration = 300;

function resolveVersion(value: string | string[] | undefined): number | undefined {
  if (typeof value !== "string") return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

export default async function JobPage(props: PageProps<"/jobs/[slug]">) {
  const user = await requireUser();
  const { slug } = await props.params;
  const searchParams = await props.searchParams;
  const s = scopedFor(user.id);
  const view = await getJobView(s, slug);
  if (!view) {
    notFound();
  }

  const vocabulary = vocabularyOf((await getActivePack(s)).pack);
  const state = toOpportunityState(view);
  const controls = stageControlsFor(state, new Date());
  const tab = resolveJobTab(searchParams.tab);
  const messageCount = await s.message.countForOpportunity(view.opportunity.id);
  const docRef = parseDocRef(searchParams.doc);
  const version = resolveVersion(searchParams.v);
  const stageOptions = view.stages.map((stage) => ({ id: stage.id, label: stage.label }));
  const basePath = `/jobs/${slug}`;

  return (
    <div className="page-column flex flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <JobHeader
        opportunity={view.opportunity}
        companyName={view.company.name}
        needsReview={view.opportunity.needsReview}
        illustration={await loadJobIllustration(s, slug, view.opportunity, illustrateDeps(), (task) => after(task))}
        actions={<CopyForClaude slug={view.opportunity.slug} tab={tab} />}
      />
      <StageStepper
        opportunity={view.opportunity}
        companyName={view.company.name}
        stages={view.stages}
        currentStageId={view.opportunity.currentStageId!}
        controls={controls}
        vocabulary={vocabulary}
      />
      <NextActionBar opportunity={view.opportunity} />
      <div>
        <JobTabs activeTab={tab} basePath={basePath} counts={{ communications: messageCount }} />
        {tab === "overview" && (
          <TabOverview
            opportunity={view.opportunity}
            company={view.company}
            opportunityId={view.opportunity.id}
            fit={fitCardModel({
              opportunity: view.opportunity,
              profile: await loadFitProfile(s),
              aiOn: getAiDriver() !== null,
              now: new Date(),
              // Worked out once from the balance: a job already scored keeps its score.
              outOfCredits: await outOfCredits(s),
            })}
          />
        )}
        {tab === "research" && (
          <TabResearch
            s={s}
            slug={view.opportunity.slug}
            opportunityId={view.opportunity.id}
            companyId={view.company.id}
            companyName={view.company.name}
            jobDocuments={view.documents}
            docRef={docRef}
            basePath={basePath}
            stages={stageOptions}
          />
        )}
        {tab === "people" && (
          <TabPeople opportunityId={view.opportunity.id} stages={stageOptions} people={view.people} />
        )}
        {tab === "documents" && (
          <TabDocuments
            s={s}
            opportunityId={view.opportunity.id}
            companyId={view.company.id}
            jobDocuments={view.documents}
            docRef={docRef}
            version={version}
            basePath={basePath}
            stages={stageOptions}
          />
        )}
        {tab === "communications" && (
          <TabCommunications
            opportunityId={view.opportunity.id}
            messages={await s.message.listForOpportunity(view.opportunity.id)}
            people={view.people.map((link) => link.person.name)}
            jobLabel={`${view.opportunity.roleTitle} at ${view.company.name}`}
          />
        )}
        {tab === "timeline" && <TabTimeline opportunityId={view.opportunity.id} events={view.events} />}
        {tab === "prep" && (
          <TabPrep
            s={s}
            opportunityId={view.opportunity.id}
            companyId={view.company.id}
            jobDocuments={view.documents}
            docRef={docRef}
            basePath={basePath}
            stages={view.stages}
            slug={slug}
            userHash={userHash(user.id)}
          />
        )}
      </div>
    </div>
  );
}

async function outOfCredits(s: ReturnType<typeof scopedFor>): Promise<boolean> {
  const balance = await getBalance(s, new Date());
  return balance !== null && totalCredits(balance) < TASK_COSTS.score_fit;
}
