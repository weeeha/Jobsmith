import Link from "next/link";

import { ROW_CLASS, ROW_HOVER_CLASS, STRETCHED_LINK_CLASS } from "@/components/card-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { Badge } from "@/components/ui/badge";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import type { JobLine } from "@/lib/reports/jobs";
import { cn } from "@/lib/utils";

/**
 * The jobs behind a number. Each row links to the job and says where it
 * stands: its stage, or how it closed. `notes` adds a short reading per job,
 * such as "41 days".
 */
export function JobList({ lines, notes, empty }: { lines: JobLine[]; notes?: Map<string, string>; empty: string }) {
  if (lines.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul data-slot="job-list" className="flex flex-col divide-y divide-border">
      {lines.map((line) => {
        const note = notes?.get(line.id);
        return (
          <li key={line.id} className={cn(ROW_CLASS, ROW_HOVER_CLASS, "flex items-center gap-3 py-2")}>
            <span className="flex min-w-0 flex-1 flex-col">
              <Link
                href={`/jobs/${line.slug}`}
                aria-label={`${line.roleTitle} at ${line.companyName}`}
                className={cn(STRETCHED_LINK_CLASS, "self-start rounded-sm text-sm break-words text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring")}
              >
                {line.roleTitle}
              </Link>
              <span className="text-xs break-words text-muted-foreground">
                <CompanyLink companyId={line.companyId} name={line.companyName} />
                {note ? `, ${note}` : null}
              </span>
            </span>
            {line.closedReason ? (
              <Badge variant="outline" className="shrink-0 text-muted-foreground">
                {CLOSED_REASON_LABELS[line.closedReason]}
              </Badge>
            ) : (
              <Badge variant="secondary" className="shrink-0 text-foreground">
                {line.stageLabel}
              </Badge>
            )}
          </li>
        );
      })}
    </ul>
  );
}
