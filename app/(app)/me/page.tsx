import { AboutCard } from "@/components/me/about-editor";
import { EducationCard } from "@/components/me/education-editor";
import { ExperienceCard } from "@/components/me/experience-editor";
import { FillBanner, FillProvider } from "@/components/me/fill-review";
import { MeHeader } from "@/components/me/me-header";
import { ME_PANEL_ID, MeTabs } from "@/components/me/me-tabs";
import { SkillsSummaryCard, SkillsTab } from "@/components/me/skills-editor";
import { StrengthsSummaryCard, StrengthsTab } from "@/components/me/strengths";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { isMeEmpty } from "@/lib/me/doc";
import { loadMePage } from "@/lib/me/load";
import { resolveMeTab } from "@/lib/me/tabs";

// Sets the timeout of this page's own server actions (the Next 16 docs on page-level
// maxDuration). Fill from resume awaits one model call, like the onboarding upload route.
export const maxDuration = 60;

export default async function MePage(props: PageProps<"/me">) {
  const user = await requireUser();
  const tab = resolveMeTab((await props.searchParams).tab);
  const data = await loadMePage(scopedFor(user.id));
  const { me, strengths } = data;
  const name = me.name || user.name;
  const firstRun = data.hasResume && (["about", "experience", "skills", "education"] as const).every((s) => isMeEmpty(me, s));
  const skillCount = me.skills.reduce((n, g) => n + g.skills.length, 0);

  return (
    <div className="page-column flex flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <FillProvider me={me} hasResume={data.hasResume} activeTab={tab}>
        <MeHeader me={me} name={name} headline={data.headline} showFill={!firstRun} />
        <FillBanner me={me} hasResume={data.hasResume} />
        <div>
          <MeTabs activeTab={tab} skillCount={skillCount} />
          <div id={ME_PANEL_ID} role="tabpanel" className="pt-4">
            {tab === "profile" ? (
              <div className="grid items-start gap-4 lg:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
                  <AboutCard me={me} />
                  <ExperienceCard me={me} />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <SkillsSummaryCard me={me} postings={strengths.postings} />
                  <StrengthsSummaryCard data={strengths} />
                  <EducationCard me={me} />
                </div>
              </div>
            ) : tab === "skills" ? (
              <SkillsTab me={me} />
            ) : (
              <StrengthsTab me={me} data={strengths} />
            )}
          </div>
        </div>
      </FillProvider>
    </div>
  );
}
