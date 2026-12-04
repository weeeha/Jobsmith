import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadFunnel } from "@/lib/funnel/load";
import { SearchStart } from "@/components/funnel/search-start";
import { FunnelTiles } from "@/components/funnel/tiles";
import {
  ClosesTable,
  CompaniesTable,
  ReachSection,
  ResponseByCvTable,
  ResponseBySourceSection,
  StageDaysSection,
  WeeklySection,
} from "@/components/funnel/tables";
import { WindowToggle } from "@/components/funnel/window-toggle";
import { EmptyState } from "@/components/super-ai/empty-state";
import { saveSearchStartedAction } from "./actions";

export default async function FunnelPage({ searchParams }: PageProps<"/funnel">) {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const { window } = await searchParams;
  const report = await loadFunnel(s, window, new Date());

  return (
    <div className="page-column flex min-w-0 flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl leading-7 font-semibold">Funnel</h1>
        <SearchStart value={report.searchStartedOn} action={saveSearchStartedAction} />
        <WindowToggle current={report.window} basePath="/funnel" searchEnabled={report.searchStartedOn !== null} />
      </div>

      {report.tiles.jobs === 0 ? (
        <EmptyState
          size="page"
          title="No jobs in this window yet."
          description="Jobs you add show up here once they start inside the window."
        />
      ) : (
        <>
          <FunnelTiles tiles={report.tiles} />
          <ReachSection rows={report.reached} />
          <StageDaysSection rows={report.stageDays} />
          <WeeklySection weekly={report.weekly} />
          <ResponseBySourceSection rows={report.responseBySource} response={report.response} />
          <ResponseByCvTable rows={report.responseByCv} />
          <ClosesTable rows={report.closes} />
          <CompaniesTable rows={report.companies} />
          {/* The Debriefs section joins here once the report carries one (Task 52). */}
        </>
      )}
    </div>
  );
}
