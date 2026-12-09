import { saveSearchStartedAction, saveWeeklyGoalAction } from "@/app/(app)/reports/actions";
import { SearchStart } from "@/components/funnel/search-start";
import { FunnelTiles } from "@/components/funnel/tiles";
import { WeeklyGoal } from "@/components/funnel/weekly-goal";
import { WindowToggle } from "@/components/funnel/window-toggle";
import { ReportCards } from "@/components/reports/cards";
import { EmptyState } from "@/components/super-ai/empty-state";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadFunnelFacts } from "@/lib/funnel/load";
import { recentWeekBars } from "@/lib/funnel/weekly";

export const metadata = { title: "Reports" };

const CARD_WEEKS = 8;

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser();
  const { window } = await searchParams;
  const { report, facts, timeZone, now, weeklyGoal } = await loadFunnelFacts(scopedFor(user.id), window, new Date());

  return (
    <div className="page-column flex min-w-0 flex-col gap-5 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl leading-7 font-semibold">Reports</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <WindowToggle current={report.window} basePath="/reports" searchEnabled={report.searchStartedOn !== null} />
          <SearchStart value={report.searchStartedOn} action={saveSearchStartedAction} />
          <WeeklyGoal value={weeklyGoal} action={saveWeeklyGoalAction} />
        </div>
      </div>

      {report.tiles.jobs === 0 ? (
        <EmptyState
          size="page"
          title="No jobs in this window yet."
          description="Jobs you add show up here once they start inside the window."
        />
      ) : (
        <>
          <FunnelTiles tiles={report.tiles} window={report.window} />
          <ReportCards report={report} recent={recentWeekBars(facts, timeZone, now, CARD_WEEKS)} weeklyGoal={weeklyGoal} />
        </>
      )}
    </div>
  );
}
