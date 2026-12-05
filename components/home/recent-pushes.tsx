import Link from "next/link";

import { ROW_CLASS, ROW_HOVER_CLASS, STRETCHED_LINK_CLASS } from "@/components/card-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { LocalTime } from "@/components/local-time";
import { SIDE_COPY } from "@/lib/attention/copy";
import { kindInfo } from "@/lib/artifacts/kinds";
import { formatDocRef } from "@/lib/artifacts/tabs";
import type { RecentPush } from "@/lib/db/scoped";
import { cn } from "@/lib/utils";

const LINE_LINK =
  "relative z-10 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring";

// Opens the pushed document itself, on the tab its kind lives under.
function hrefFor(push: RecentPush): string {
  const tab = kindInfo(push.kind).tab;
  if (push.job) return `/jobs/${push.job.slug}?tab=${tab}&doc=${formatDocRef({ scope: "opportunity", key: push.key })}`;
  if (push.companyJobSlug) {
    return `/jobs/${push.companyJobSlug}?tab=${tab}&doc=${formatDocRef({ scope: "company", key: push.key })}`;
  }
  return "/companies";
}

export function RecentPushes({ pushes }: { pushes: RecentPush[] }) {
  return (
    <section aria-labelledby="home-pushes" className="well p-4 text-sm">
      <h2 id="home-pushes" className="font-medium text-foreground">
        {SIDE_COPY.pushes}
      </h2>
      {pushes.length === 0 ? (
        <p className="mt-3 text-muted-foreground">{SIDE_COPY.noPushes}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1">
          {pushes.map((push) => (
            // The document opens from anywhere on its row (its title stretches over it);
            // the job and the company open their own pages, above that stretch.
            <li key={push.id} className={cn(ROW_CLASS, ROW_HOVER_CLASS, "min-w-0 py-1")}>
              <div className="flex items-baseline justify-between gap-2">
                <Link
                  href={hrefFor(push)}
                  className={cn(STRETCHED_LINK_CLASS, "min-w-0 break-words rounded-sm font-medium text-foreground underline-offset-4 outline-none after:rounded-md hover:underline focus-visible:ring-2 focus-visible:ring-ring")}
                >
                  {push.title}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground">
                  <LocalTime value={push.createdAt} mode="datetime" />
                </span>
              </div>
              <p className="break-words text-xs text-muted-foreground">
                {push.job ? (
                  <>
                    <Link href={`/jobs/${push.job.slug}`} className={LINE_LINK}>
                      {push.job.roleTitle}
                    </Link>
                    {", "}
                    <CompanyLink companyId={push.companyId} name={push.companyName} />
                  </>
                ) : (
                  <>
                    <CompanyLink companyId={push.companyId} name={push.companyName} />, shared research
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
