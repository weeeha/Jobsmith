import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { loadCompanyProfile } from "@/lib/companies/profile";
import { EmptyState } from "@/components/super-ai/empty-state";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import { CompanyCard } from "@/components/companies/company-card";
import { CompanyProfilePanel } from "@/components/companies/company-profile-panel";

// The first scan of a newly tracked company runs inside the Track action (20 seconds), and
// Check now and Edit link scan in the action too (docs on route segment config: maxDuration).
export const maxDuration = 60;

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const companies = await loadCompanyOverviews(s);
  // ?company=<id> opens that company's profile panel over the list. An id
  // that is not one of the user's companies opens nothing.
  const { company: openId } = await searchParams;
  const open = typeof openId === "string" ? companies.find((company) => company.id === openId) : undefined;
  const profile = open ? await loadCompanyProfile(s, open) : null;
  const tracked = companies.filter((company) => company.tracking !== null).length;
  const activeJobs = companies.reduce((sum, company) => sum + company.jobs.filter((job) => !job.closed).length, 0);

  return (
    // One readable width; the header lines up with the cards under it.
    <div className="flex w-full max-w-6xl flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl leading-7 font-semibold">Companies</h1>
          {companies.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              {companies.length} {companies.length === 1 ? "company" : "companies"}, {tracked} tracked, {activeJobs} active{" "}
              {activeJobs === 1 ? "job" : "jobs"}
            </p>
          ) : null}
        </div>
        <TrackCompanyDialog mode="track" triggerLabel="Track a company" triggerVariant="default" />
      </div>
      {companies.length === 0 ? (
        <EmptyState size="page" title="No companies yet." description="Companies appear here when you add a job." />
      ) : (
        // White cards straight on the soft grey page: three levels and no more.
        // unslop-waive LAY-4 · the grid holds one card per company the user has, three across only on a wide screen and one on a phone · a company list of any length, as the Companies artboard draws it, not three marketing cards
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {companies.map((company) => (
            <li key={company.id} className="min-w-0">
              <CompanyCard company={company} />
            </li>
          ))}
        </ul>
      )}
      {profile ? <CompanyProfilePanel key={profile.overview.id} profile={profile} closeHref="/companies" /> : null}
    </div>
  );
}
