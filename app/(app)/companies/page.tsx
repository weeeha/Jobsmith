import Link from "next/link";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { formatDocRef } from "@/lib/artifacts/tabs";
import { EmptyState } from "@/components/super-ai/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import { CARD_ACTION_CLASS } from "@/components/card-actions";
import { TrackingLine } from "@/components/feed/tracking-line";

// The first scan of a newly tracked company runs inside the Track action (20 seconds), and
// Check now and Edit link scan in the action too (docs on route segment config: maxDuration).
export const maxDuration = 60;

export default async function CompaniesPage() {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const companies = await loadCompanyOverviews(s);

  return (
    <div className="flex flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl leading-7 font-semibold">Companies</h1>
        <TrackCompanyDialog mode="track" triggerLabel="Track a company" triggerVariant="default" />
      </div>
      {companies.length === 0 ? (
        <EmptyState
          size="page"
          title="No companies yet."
          description="Companies appear here when you add a job."
        />
      ) : (
        // White cards straight on the soft grey page: three levels and no more
        // (Nick, 2026-11-30: no extra grey layer around a list of cards).
        <ul className="flex flex-col gap-3">
          {companies.map((company) => (
            <li key={company.id}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="break-words text-base font-medium text-foreground">{company.name}</h2>
                    {company.tracking ? null : (
                      <TrackCompanyDialog mode="track" companyId={company.id} companyName={company.name} triggerLabel="Track" triggerClassName={CARD_ACTION_CLASS} />
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {company.jobs.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No jobs.</p>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {company.jobs.map((job) => (
                        <li key={job.slug} className="break-words text-sm">
                          <Link
                            href={`/jobs/${job.slug}`}
                            className="rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {job.roleTitle}
                          </Link>{" "}
                          <span className="text-muted-foreground">{job.stageLabel}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {company.research.length > 0 ? (
                    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                      <h3 className="text-sm font-medium text-foreground">Shared research</h3>
                      <ul className="flex flex-col gap-1.5">
                        {company.research.map((doc) => (
                          <li key={doc.key} className="break-words text-sm">
                            <Link
                              href={`/jobs/${doc.jobSlug}?tab=research&doc=${formatDocRef({ scope: "company", key: doc.key })}`}
                              className="rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {doc.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {company.tracking ? (
                    <TrackingLine companyId={company.id} companyName={company.name} view={company.tracking} />
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
