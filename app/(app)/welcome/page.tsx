import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { getProfile } from "@/lib/profile";
import { getDraft } from "@/lib/onboarding/draft";
import { ResumeStep } from "@/components/onboarding/resume-step";
import { ReviewStep } from "@/components/onboarding/review-step";
import { JobsStep } from "@/components/onboarding/jobs-step";
import { getActivePack } from "@/lib/packs/active";
import { getPreferences } from "@/lib/preferences/save";
import { JOBS_STEP_PATH } from "@/lib/onboarding/welcome";
import { discardDraftAction, saveJobTargetsAction, saveOnboardingAction, skipOnboardingAction } from "./actions";

// Reading a file and one model call happen in the upload route; the page only
// shows the result, so the default duration is enough here.
export default async function WelcomePage(props: PageProps<"/welcome">) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const rawDraft = typeof searchParams.draft === "string" ? searchParams.draft : null;
  // A malformed id would make Postgres throw, so it is treated as no draft.
  const draftId = rawDraft !== null && z.uuid().safeParse(rawDraft).success ? rawDraft : null;
  const s = scopedFor(user.id);
  const draft = draftId ? await getDraft(s, draftId, new Date()) : null;

  if (draftId && draft) {
    const profile = await getProfile(s);
    return (
      <div className="px-4 pt-5 pb-6 md:px-6">
        <ReviewStep
          draft={draft}
          generationId={draftId}
          timezone={profile.timezone}
          action={saveOnboardingAction}
          onDiscard={discardDraftAction.bind(null, draftId)}
        />
      </div>
    );
  }

  // The resume was skipped: ask for the jobs directly instead.
  if (searchParams.step === "jobs") {
    const [preferences, active] = await Promise.all([getPreferences(s), getActivePack(s)]);
    return (
      <div className="px-4 pt-5 pb-6 md:px-6">
        <JobsStep
          initial={{
            titles: preferences.titles,
            seniority: preferences.seniority,
            locations: preferences.locations,
            workModes: preferences.workModes,
          }}
          levels={active.pack.seniority}
          action={saveJobTargetsAction}
          onSkip={skipOnboardingAction}
        />
      </div>
    );
  }

  return (
    <div className="p-6">
      <ResumeStep skipHref={JOBS_STEP_PATH} />
    </div>
  );
}
