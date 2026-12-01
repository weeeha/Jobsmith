import type * as React from "react";
import { CalendarDays, Kanban, Table2 } from "lucide-react";

import { JobSetSwitch } from "@/components/jobs/job-set-switch";
import { SegmentedLinks } from "@/components/jobs/segmented-links";
import { JOB_VIEWS, viewHref, type JobSet, type JobViewId } from "@/lib/jobs/views";

// The Board view's icon is the rail's Board icon, so the two read as one place.
const VIEW_ICONS: Record<JobViewId, React.ReactNode> = {
  board: <Kanban aria-hidden="true" />,
  table: <Table2 aria-hidden="true" />,
  calendar: <CalendarDays aria-hidden="true" />,
};

/**
 * The header every job view shares (the draft's JobsHeader): "Jobs", a hint
 * for the current view and Add job, then the switch between views on the
 * left and Active and Closed on the right. The second row wraps on a phone,
 * where the view switch keeps only its icons.
 */
export function JobsHeader({
  view,
  set,
  hint,
  action,
}: {
  view: JobViewId;
  set: JobSet;
  hint: string;
  /** Add job: the Board's portal slot, or AddJobButton on the other views. */
  action: React.ReactNode;
}) {
  const current = JOB_VIEWS.find((v) => v.id === view)!;

  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-50 flex-1">
          <h1 className="text-xl leading-7 font-semibold">Jobs</h1>
          <p className="mt-0.5 hidden text-xs text-muted-foreground md:block">{hint}</p>
        </div>
        {action}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SegmentedLinks
          label="Views"
          compactLabels
          links={JOB_VIEWS.map((v) => ({
            href: viewHref(v.path, set),
            label: v.label,
            current: v.id === view,
            icon: VIEW_ICONS[v.id],
          }))}
        />
        <span className="flex-1" />
        <JobSetSwitch set={set} path={current.path} />
      </div>
    </header>
  );
}
