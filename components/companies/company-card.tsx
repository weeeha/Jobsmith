"use client";

import * as React from "react";
import Link from "next/link";
import { FileText } from "lucide-react";

import { cn } from "@/lib/utils";
import { CARD_ACTION_CLASS } from "@/components/card-actions";
import { CompanyLogo } from "@/components/companies/company-logo";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import { TrackingLine } from "@/components/feed/tracking-line";
import { EditCompanyDialog } from "@/components/job/edit-company-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDocRef } from "@/lib/artifacts/tabs";
import type { CompanyOverview } from "@/lib/companies/overview";

const LINK_CLASS =
  "rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * One company on the Companies page: logo or initials, name, facts, the
 * short description, the user's jobs there, shared research and the
 * tracking line. Actions show on hover and keyboard focus (touch keeps
 * them visible or behind More), so at rest the card is content only.
 */
export function CompanyCard({ company }: { company: CompanyOverview }) {
  const [editOpen, setEditOpen] = React.useState(false);
  const active = company.jobs.filter((job) => !job.closed).length;
  const closed = company.jobs.length - active;
  const headingId = `company-${company.id}`;

  return (
    // Lifts like the Feed and Board cards: the shadow deepens and the card rises 1px (dark: the surface steps up).
    <Card
      role="article"
      aria-labelledby={headingId}
      className="h-full gap-0 py-0 transition duration-base ease-standard hover:shadow-lift-hover motion-safe:hover:-translate-y-px dark:hover:bg-surface-secondary"
    >
      <div className="flex items-start gap-3 px-4 pt-4">
        <CompanyLogo name={company.name} src={company.logoUrl} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* Edit shares a line with the name only, so the facts under it get the card's full width. */}
          <div className="flex min-h-6 items-start gap-2">
            <h2 id={headingId} className="min-w-0 flex-1 break-words text-base font-semibold text-foreground">
              {/* A heading that opens the profile: no underline (design rule 7), the ring shows focus. */}
              <Link
                href={`/companies?company=${company.id}`}
                scroll={false}
                className="rounded-sm outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {company.name}
              </Link>
            </h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditOpen(true)} className={cn(CARD_ACTION_CLASS, "-my-1 flex-none")} aria-label={`Edit ${company.name}`}>
              Edit
            </Button>
          </div>
          {company.facts.length > 0 ? (
            // One line: a wrapped facts line left a dot hanging at the end and made the cards uneven.
            <p className="truncate text-xs text-muted-foreground" title={company.facts.join(" · ")}>
              {company.facts.join(" · ")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="px-4 pt-3">
        {company.summary ? (
          <p className="line-clamp-2 break-words text-sm text-muted-foreground" title={company.summary}>
            {company.summary}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            No description yet.{" "}
            <button type="button" onClick={() => setEditOpen(true)} className={cn(LINK_CLASS, "font-medium underline")}>
              Add one
            </button>
          </p>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 px-4 py-3">
        <div className="flex min-h-5 items-center gap-3">
          <h3 className="flex-none text-xs font-medium text-muted-foreground">
            Your jobs <span className="text-foreground">{closed > 0 ? `${active} active, ${closed} closed` : active}</span>
          </h3>
          {/* Research shared by every job here sits on the heading line, so a card with research is no taller than one without. */}
          {company.research.length > 0 ? (
            <ul className="flex min-w-0 flex-1 items-center justify-end gap-3">
              {company.research.map((doc) => (
                <li key={doc.key} className="flex min-w-0 items-center gap-1.5 text-xs">
                  <FileText aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <Link
                    href={`/jobs/${doc.jobSlug}?tab=research&doc=${formatDocRef({ scope: "company", key: doc.key })}`}
                    className={cn(LINK_CLASS, "min-w-0 truncate font-medium")}
                  >
                    {doc.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {company.jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">None on your board yet.</p>
        ) : (
          <ul className="flex flex-col">
            {company.jobs.map((job) => (
              <li key={job.slug} className="flex min-h-8 items-center gap-3 text-sm">
                <Link href={`/jobs/${job.slug}`} className={cn(LINK_CLASS, "min-w-0 flex-1 truncate")}>
                  {job.roleTitle}
                </Link>
                <Badge variant={job.closed ? "outline" : "secondary"}>{job.stageLabel}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto px-4 pb-4">
        {company.tracking ? (
          <TrackingLine companyId={company.id} companyName={company.name} view={company.tracking} />
        ) : (
          // The same shape as a tracked company's tracking line (one text line, then the
          // action row), so every card in a row ends on the same lines.
          <div className="flex flex-col gap-2 border-t border-border pt-3 text-sm">
            <p className="text-muted-foreground">
              <span className="block truncate font-medium text-foreground">Not tracked</span>
              <span className="block truncate">New roles here do not reach your Feed.</span>
            </p>
            <div className="flex items-center">
              <TrackCompanyDialog mode="track" companyId={company.id} companyName={company.name} triggerLabel="Track" triggerClassName={CARD_ACTION_CLASS} />
            </div>
          </div>
        )}
      </div>

      <EditCompanyDialog company={company.company} open={editOpen} onOpenChange={setEditOpen} />
    </Card>
  );
}
