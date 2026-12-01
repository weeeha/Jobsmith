import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { scopedFor, type Scoped } from "@/lib/db/scoped";
import { getJobView } from "@/lib/pipeline/read";
import { toOpportunityState, stageControlsFor } from "@/lib/pipeline/stage-controls";
import { parseDocRef } from "@/lib/artifacts/tabs";
import { JobHeader } from "@/components/job/job-header";
import { StageStepper } from "@/components/job/stage-stepper";
import { NextActionBar } from "@/components/job/next-action-bar";
import { JobTabs, type JobTabId } from "@/components/job/job-tabs";
import { TabOverview } from "@/components/job/tab-overview";
import { TabResearch } from "@/components/job/tab-research";
import { TabPeople } from "@/components/job/tab-people";
import { TabDocuments } from "@/components/job/tab-documents";
import { TabTimeline } from "@/components/job/tab-timeline";
import { TabPrep } from "@/components/job/tab-prep";
import { getAiDriver } from "@/lib/ai";
import { fitCardModel } from "@/lib/fit/card";
import { loadFitProfile } from "@/lib/fit/profile";
import { expireCharacterPhoto } from "@/lib/illustrate/character";
import { sceneSchema } from "@/lib/illustrate/scene";
import { DEFAULT_STYLE, ILLUSTRATION_STYLES, isStalePending, type IllustrationStyle } from "@/lib/illustrate/values";
import { getPreferences } from "@/lib/preferences/save";
import type { JobIllustrationData } from "@/components/job/job-illustration";

// Sets the timeout of this page's own server actions (the Next 16 docs on
// page-level maxDuration). Scoring a job from the fit card awaits one model
// call of up to 20 seconds, past the framework's default.
export const maxDuration = 60;

const TAB_IDS: readonly JobTabId[] = ["overview", "research", "people", "documents", "timeline", "prep"];

function resolveTab(value: string | string[] | undefined): JobTabId {
  return typeof value === "string" && (TAB_IDS as readonly string[]).includes(value) ? (value as JobTabId) : "overview";
}

function resolveVersion(value: string | string[] | undefined): number | undefined {
  if (typeof value !== "string") return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

function resolveStyle(own: string | null, fallback: string): IllustrationStyle {
  for (const value of [own, fallback]) {
    if ((ILLUSTRATION_STYLES as readonly string[]).includes(value ?? "")) return value as IllustrationStyle;
  }
  return DEFAULT_STYLE;
}

// The style shown is the job's own choice, else the user's default. The scene
// is the shown row's, or the one any other style of the job drew (one scene
// belongs to all styles), so the band keeps its palette while a style is new.
async function loadIllustration(
  s: Scoped,
  slug: string,
  opportunity: { id: string; illustrationStyle: string | null },
): Promise<JobIllustrationData> {
  const style = resolveStyle(opportunity.illustrationStyle, (await getPreferences(s)).illustrationStyle);
  const row = await s.illustration.get(opportunity.id, style);
  const stored = row?.scene ?? (await s.illustration.anyScene(opportunity.id));
  const parsed = sceneSchema.safeParse(stored);
  return {
    opportunitySlug: slug,
    style,
    status: row?.status ?? null,
    stale: row?.status === "pending" && isStalePending(row.startedAt, new Date()),
    imageVersion: row?.status === "done" ? row.updatedAt.getTime() : null,
    scene: parsed.success ? parsed.data : null,
  };
}

export default async function JobPage(props: PageProps<"/jobs/[slug]">) {
  const user = await requireUser();
  const { slug } = await props.params;
  const searchParams = await props.searchParams;
  const s = scopedFor(user.id);
  // A photo left unaccepted for over 7 days is deleted whenever a page that
  // could show or use it loads.
  await expireCharacterPhoto(s, new Date());
  const view = await getJobView(s, slug);
  if (!view) {
    notFound();
  }

  const state = toOpportunityState(view);
  const controls = stageControlsFor(state, new Date());
  const tab = resolveTab(searchParams.tab);
  const docRef = parseDocRef(searchParams.doc);
  const version = resolveVersion(searchParams.v);
  const stageOptions = view.stages.map((stage) => ({ id: stage.id, label: stage.label }));
  const basePath = `/jobs/${slug}`;

  return (
    <div className="flex flex-col gap-6 p-6">
      <JobHeader
        opportunity={view.opportunity}
        companyName={view.company.name}
        needsReview={view.opportunity.needsReview}
        illustration={await loadIllustration(s, slug, view.opportunity)}
      />
      <StageStepper
        opportunity={view.opportunity}
        companyName={view.company.name}
        stages={view.stages}
        currentStageId={view.opportunity.currentStageId!}
        controls={controls}
      />
      <NextActionBar opportunity={view.opportunity} />
      <div>
        <JobTabs activeTab={tab} basePath={basePath} />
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
            })}
          />
        )}
        {tab === "research" && (
          <TabResearch
            s={s}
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
          />
        )}
      </div>
    </div>
  );
}
