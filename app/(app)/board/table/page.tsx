import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { JobsHeader } from "@/components/jobs/jobs-header";
import { AddJobButton } from "@/components/jobs/add-job-button";
import { ActiveJobsTable, ClosedJobsTable } from "@/components/jobs/jobs-table";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { ScoringRefresh } from "@/components/fit/use-scoring-refresh";
import { companyLogoUrl } from "@/lib/companies/logo-url";
import { cardFit } from "@/lib/fit/board";
import { activeRow, closedRow } from "@/lib/jobs/table";
import { JOB_VIEWS, jobSetFrom } from "@/lib/jobs/views";
import { getPreferences } from "@/lib/preferences/save";
import { getActivePack } from "@/lib/packs/active";
import { vocabularyOf } from "@/lib/packs/vocabulary";

// Add job here runs the Board's own action, whose worst path is about 23s
// (see the Board page).
export const maxDuration = 60;

export default async function JobsTablePage(props: PageProps<"/board/table">) {
  const user = await requireUser();
  const set = jobSetFrom((await props.searchParams).view);
  const s = scopedFor(user.id);
  const vocabulary = vocabularyOf((await getActivePack(s)).pack);
  const companies = await s.company.list();
  // Company names are unique per user (company_user_name_key_unique), and the
  // job queries carry the name, so the logo is found by it.
  const logos = new Map(companies.map((c) => [c.name, companyLogoUrl(c)]));
  const now = new Date();

  let table: React.ReactNode;
  let scoring = false;
  if (set === "closed") {
    const cards = await s.opportunity.listClosed();
    table = <ClosedJobsTable rows={cards.map((card) => closedRow(card, logos.get(card.companyName) ?? null))} />;
  } else {
    const cards = await s.opportunity.listBoard();
    const preferences = await getPreferences(s);
    const rows = cards.map((card) => activeRow(card, cardFit(card, preferences, now), logos.get(card.companyName) ?? null, now));
    scoring = rows.some((row) => row.fit?.scoring);
    table = <ActiveJobsTable rows={rows} vocabulary={vocabulary} />;
  }

  return (
    <div className="px-4 pt-5 pb-6 md:flex md:flex-1 md:flex-col md:px-6">
      <JobsHeader
        view="table"
        set={set}
        hint={JOB_VIEWS.find((v) => v.id === "table")!.hint}
        action={<AddJobButton companyNames={companies.map((c) => c.name)} vocabulary={vocabulary} />}
      />
      <div className="mt-4">{table}</div>
      <ScoringRefresh active={scoring} />
      <RefreshOnFocus />
    </div>
  );
}
