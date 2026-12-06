"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText } from "lucide-react";

import { saveCompanyNotesAction, stopTrackingAction } from "@/app/(app)/companies/actions";
import { CompanyLogo } from "@/components/companies/company-logo";
import { TrackCompanyDialog } from "@/components/feed/track-company-dialog";
import { BAND_TONE, ToneChip } from "@/components/fit/fit-chips";
import { FloatPanel, FloatPanelBody, FloatPanelHeader } from "@/components/float-panel";
import { EditCompanyDialog } from "@/components/job/edit-company-dialog";
import { LocalTime } from "@/components/local-time";
import { Markdown } from "@/components/markdown";
import { PersonAvatar } from "@/components/person-avatar";
import { DetailTabs, type DetailTabItem } from "@/components/super-ai/detail-tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDocRef } from "@/lib/artifacts/tabs";
import type { CompanyProfile } from "@/lib/companies/profile";
import { FIT_BAND_WORDS } from "@/lib/fit/bands";
import { PERSON_ROLE_LABELS } from "@/lib/pipeline/labels";
import { cn } from "@/lib/utils";

type SectionId = "overview" | "jobs" | "people" | "notes" | "reviews" | "research";

const ROW_LINK_CLASS =
  "-mx-2 flex min-h-10 items-center gap-3 rounded-lg px-2 py-1.5 outline-none transition-colors duration-fast ease-standard hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring";
const TEXT_LINK_CLASS =
  "rounded-sm font-medium text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The company profile, on the floating side panel: who the company is, the
 * roles it has open and the user's own jobs there, the people, the user's
 * notes and the research, as tabs under the company's name. Opened by `?company=<id>` on
 * the Companies page; closing goes back to `closeHref`.
 *
 * It shows only what the app stores. Reviews shows the review summary saved
 * on the company (Jobsmith never fetches reviews), or an empty state without
 * one; product images and headcount facts from the draft are left out until
 * there is somewhere to keep them.
 */
export function CompanyProfilePanel({ profile, closeHref }: { profile: CompanyProfile; closeHref: string }) {
  const router = useRouter();
  const [section, setSection] = React.useState<SectionId>("overview");
  const [editOpen, setEditOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [notice, setNotice] = React.useState<string | null>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const { overview } = profile;
  const titleId = `company-profile-${overview.id}`;
  const bodyId = `${titleId}-body`;

  const sections: (DetailTabItem & { id: SectionId })[] = [
    { id: "overview", label: "Overview" },
    // The dot marks roles the user has not opened in the Feed yet.
    { id: "jobs", label: "Jobs", count: profile.openRoles.length + profile.jobs.length, attention: profile.openRoles.some((role) => role.isNew) },
    { id: "people", label: "People", count: profile.people.length },
    { id: "notes", label: "Notes" },
    { id: "reviews", label: "Reviews" },
    { id: "research", label: "Research", count: profile.research.length },
  ];
  const current = sections.find((item) => item.id === section) ?? sections[0];

  function stopTracking() {
    startTransition(async () => {
      const result = await stopTrackingAction(overview.id);
      // Said inside the panel: the page's own live region is hidden while a modal is open.
      setNotice(result?.ok ? `Stopped tracking ${overview.name}.` : (result?.message ?? "Something went wrong."));
    });
  }

  return (
    <FloatPanel
      open
      onOpenChange={(open) => (open ? undefined : router.push(closeHref, { scroll: false }))}
      labelledBy={titleId}
      initialFocus={headingRef}
    >
      <FloatPanelHeader
        backLabel="Back to Companies"
        label="Company"
        className="border-b-0 pb-0"
        actions={
          profile.websiteUrl ? (
            <a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer nofollow" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Website
              <ExternalLink aria-hidden="true" />
            </a>
          ) : null
        }
      />

      <div data-slot="company-profile-head" className="flex flex-none flex-wrap items-start gap-4 px-6 pt-3 pb-2 max-sm:px-4">
        <CompanyLogo name={overview.name} src={overview.logoUrl} size="lg" />
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className="text-xl leading-7 font-semibold break-words text-foreground outline-none">
            {overview.name}
          </h2>
          {overview.summary ? (
            <p className="max-w-prose break-words text-muted-foreground">{overview.summary}</p>
          ) : (
            <p className="text-muted-foreground">
              No description yet.{" "}
              <button type="button" onClick={() => setEditOpen(true)} className={TEXT_LINK_CLASS}>
                Add one
              </button>
            </p>
          )}
          {notice ? (
            <p role="status" className="break-words text-muted-foreground">
              {notice}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {overview.tracking ? (
            <Button type="button" variant="outline" onClick={stopTracking} disabled={pending}>
              Stop tracking
            </Button>
          ) : (
            <TrackCompanyDialog mode="track" companyId={overview.id} companyName={overview.name} triggerLabel="Track" triggerVariant="default" triggerSize="default" />
          )}
          <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
            Edit company
          </Button>
        </div>
      </div>

      {/* The sections are tabs across the top (owner, 2026-12-01: not a list down the right side).
          The strip scrolls sideways on a phone; the extra pixel under the tabs keeps their marker inside it. */}
      <div data-slot="company-profile-tabs" className="flex-none border-b px-6 max-sm:overflow-x-auto max-sm:px-4">
        <DetailTabs
          ariaLabel="Company sections"
          controls={bodyId}
          items={sections}
          activeId={current.id}
          onSelect={(id) => setSection(id as SectionId)}
          className="w-max min-w-full border-b-0 pb-px"
        />
      </div>

      <FloatPanelBody id={bodyId} label={current.label}>
        {current.id === "overview" ? <OverviewSection profile={profile} /> : null}
        {current.id === "jobs" ? <JobsSection profile={profile} /> : null}
        {current.id === "people" ? <PeopleSection profile={profile} /> : null}
        {/* Always mounted, so a note being written survives a look at another tab. */}
        <div hidden={current.id !== "notes"}>
          <NotesSection companyId={overview.id} notes={profile.notesMd} />
        </div>
        {current.id === "reviews" ? <ReviewsSection profile={profile} /> : null}
        {current.id === "research" ? <ResearchSection profile={profile} /> : null}
      </FloatPanelBody>

      <EditCompanyDialog company={overview.company} open={editOpen} onOpenChange={setEditOpen} />
    </FloatPanel>
  );
}

function SectionHeading({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h3 className="text-base font-semibold text-foreground">
      {children}
      {count !== undefined ? <span className="ps-2 text-sm font-normal text-text-tertiary tabular-nums">{count}</span> : null}
    </h3>
  );
}

function EmptyNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex max-w-prose flex-col gap-2 py-2">
      <p className="text-base font-semibold text-foreground">{title}</p>
      <p className="text-muted-foreground">{children}</p>
    </div>
  );
}

function OverviewSection({ profile }: { profile: CompanyProfile }) {
  const { company, tracking } = profile.overview;
  const rows: { label: string; value: React.ReactNode }[] = [];
  if (company.size?.trim()) rows.push({ label: "Size", value: company.size.trim() });
  if (company.industry?.trim()) rows.push({ label: "Industry", value: company.industry.trim() });
  if (company.hq?.trim()) rows.push({ label: "Location", value: company.hq.trim() });
  if (company.careersUrl?.trim()) {
    rows.push({
      label: "Careers page",
      value: (
        <a href={company.careersUrl.trim()} target="_blank" rel="noopener noreferrer nofollow" className={TEXT_LINK_CLASS}>
          {company.careersUrl.trim().replace(/^https?:\/\//i, "")}
        </a>
      ),
    });
  }
  rows.push({ label: "Jobs read from", value: tracking ? tracking.reader : "Not set. Track this company to see new roles from its careers page." });
  rows.push({
    label: "Tracking",
    value: tracking ? (
      <>
        Tracked.{" "}
        {tracking.lastCheck ? (
          <>
            Checked <LocalTime value={tracking.lastCheck} mode="datetime" />.
          </>
        ) : (
          "Not checked yet."
        )}
        {tracking.healthLine ? ` ${tracking.healthLine}` : ""}
      </>
    ) : (
      "Not tracked"
    ),
  });

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div key={row.label} className="flex gap-4 border-b border-border py-2.5 first:pt-0">
            <dt className="w-32 flex-none text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 flex-1 break-words text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The user's own notes on the company: read as written, or a text box to
 * write them. With no notes yet the box is open from the start. Blank text
 * clears the notes.
 */
function NotesSection({ companyId, notes }: { companyId: string; notes: string | null }) {
  const id = React.useId();
  // What the last save stored, shown until the page's own copy catches up.
  const [saved, setSaved] = React.useState<{ from: string | null; text: string | null } | null>(null);
  const shown = saved && saved.from === notes ? saved.text : notes;
  const [draft, setDraft] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const fieldRef = React.useRef<HTMLTextAreaElement>(null);
  const editRef = React.useRef<HTMLButtonElement>(null);
  const focusNext = React.useRef<"field" | "edit" | null>(null);

  const editing = draft !== null || !shown;
  const value = draft ?? "";
  const dirty = value !== (shown ?? "") && !(value.trim() === "" && !shown);

  React.useEffect(() => {
    if (focusNext.current === "field") fieldRef.current?.focus();
    if (focusNext.current === "edit") editRef.current?.focus();
    focusNext.current = null;
  }, [editing]);

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!dirty || pending) return;
    startTransition(async () => {
      const result = await saveCompanyNotesAction(companyId, value);
      if (!result?.ok) {
        setError(result?.message ?? "Something went wrong.");
        return;
      }
      const text = value.trim() === "" ? null : value;
      setError(null);
      setSaved({ from: notes, text });
      setDraft(null);
      setStatus(text ? "Notes saved." : "Notes cleared.");
      focusNext.current = "edit";
    });
  }

  if (!editing && shown) {
    return (
      <section aria-labelledby={`${id}-heading`} className="flex max-w-2xl flex-col gap-3">
        <div className="flex min-h-8 items-center gap-3">
          <h3 id={`${id}-heading`} className="text-base font-semibold text-foreground">
            Your notes
          </h3>
          {/* Beside the heading: at the far edge of a wide panel it sat alone. */}
          <Button
            ref={editRef}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              focusNext.current = "field";
              setStatus(null);
              setDraft(shown);
            }}
          >
            Edit notes
          </Button>
        </div>
        <Markdown source={shown} headingBase={4} />
        {status ? (
          <p role="status" className="text-xs text-muted-foreground">
            {status}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <form onSubmit={save} aria-labelledby={`${id}-heading`} className="flex max-w-2xl flex-col gap-3">
      <div className="flex min-h-8 items-center">
        <h3 id={`${id}-heading`} className="text-base font-semibold text-foreground">
          Your notes
        </h3>
      </div>
      <Textarea
        ref={fieldRef}
        aria-labelledby={`${id}-heading`}
        aria-describedby={`${id}-hint`}
        aria-invalid={error ? true : undefined}
        value={value}
        onChange={(event) => {
          setDraft(event.target.value);
          setStatus(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit();
          // Escape closes the panel; with unsaved text in the box it would take the text with it.
          if (event.key === "Escape" && dirty) event.stopPropagation();
        }}
        placeholder="Who you met, what you learned, what to ask next time."
        className="min-h-40"
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Only you see these notes. Markdown works.
      </p>
      {error ? (
        <p role="alert" className="break-words text-foreground">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !dirty}>
          Save notes
        </Button>
        {shown ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              focusNext.current = "edit";
              setError(null);
              setDraft(null);
            }}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function JobsSection({ profile }: { profile: CompanyProfile }) {
  const tracked = profile.overview.tracking !== null;
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-1.5">
        <SectionHeading count={profile.openRoles.length}>Open roles from the Feed</SectionHeading>
        {profile.openRoles.length === 0 ? (
          <p className="text-muted-foreground">
            {tracked ? "No open roles right now." : "No open roles found. Track this company to see new ones."}
          </p>
        ) : (
          <ul className="flex flex-col">
            {profile.openRoles.map((role) => (
              <li key={role.id}>
                <Link href={`/feed?item=${role.id}`} className={ROW_LINK_CLASS}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("truncate text-foreground", role.isNew ? "font-semibold" : "font-medium")}>{role.roleTitle}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {role.isNew ? "New · " : ""}
                      {role.location ? `${role.location} · ` : ""}
                      First seen <LocalTime value={role.firstSeenAt} />
                    </span>
                  </span>
                  {role.fit ? (
                    <ToneChip tone={BAND_TONE[role.fit.band]} data-band={role.fit.band}>
                      {role.fit.score} {FIT_BAND_WORDS[role.fit.band]}
                    </ToneChip>
                  ) : (
                    <ToneChip tone="outline">Not scored</ToneChip>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <SectionHeading count={profile.jobs.length}>Your jobs here</SectionHeading>
        {profile.jobs.length === 0 ? (
          <p className="text-muted-foreground">None yet. Save a role from the Feed to start one.</p>
        ) : (
          <ul className="flex flex-col">
            {profile.jobs.map((job) => (
              <li key={job.slug}>
                <Link href={`/jobs/${job.slug}`} className={ROW_LINK_CLASS}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium text-foreground">{job.roleTitle}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {job.appliedAt ? (
                        <>
                          Applied <LocalTime value={job.appliedAt} />
                        </>
                      ) : (
                        <>
                          Added <LocalTime value={job.addedAt} />
                        </>
                      )}
                    </span>
                  </span>
                  <Badge variant={job.closed ? "outline" : "secondary"}>{job.stageLabel}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PeopleSection({ profile }: { profile: CompanyProfile }) {
  if (profile.people.length === 0) {
    return <EmptyNote title="No people yet.">People you add on a job&apos;s People tab show here for the whole company.</EmptyNote>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground">People you know or have spoken to here.</p>
      <ul className="flex flex-col border-t border-border">
        {profile.people.map((person) => (
          <li key={person.id} className="flex items-start gap-3 border-b border-border py-3">
            <PersonAvatar name={person.name} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="flex flex-wrap items-center gap-2">
                <span className="break-words font-medium text-foreground">{person.name}</span>
                {person.role ? <Badge variant="secondary">{PERSON_ROLE_LABELS[person.role]}</Badge> : null}
              </p>
              {person.title ? <p className="break-words text-xs text-muted-foreground">{person.title}</p> : null}
              {person.notesMd ? (
                <div className="pt-1">
                  <Markdown source={person.notesMd} headingBase={4} />
                </div>
              ) : null}
            </div>
            {person.linkedinUrl ? (
              <a
                href={person.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                aria-label={`${person.name} profile`}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Profile
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewsSection({ profile }: { profile: CompanyProfile }) {
  const { review } = profile;
  if (!review) {
    return (
      <EmptyNote title="No review summary yet.">
        Jobsmith never fetches reviews itself. Until saved summaries are added, keep what you learn about working here in this company&apos;s research.
      </EmptyNote>
    );
  }
  const rows: { label: string; value: React.ReactNode }[] = [];
  if (review.rating !== null) rows.push({ label: "Rating", value: `${review.rating.toFixed(1)} out of 5` });
  if (review.source) rows.push({ label: "From", value: review.source });
  if (review.checkedAt) rows.push({ label: "Checked", value: <LocalTime value={review.checkedAt} mode="date" /> });
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {rows.length > 0 ? (
        <dl className="flex flex-col">
          {rows.map((row) => (
            <div key={row.label} className="flex gap-4 border-b border-border py-2.5 first:pt-0">
              <dt className="w-32 flex-none text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <Markdown source={review.summaryMd} headingBase={4} />
      <p className="text-xs text-muted-foreground">Saved with this company. Jobsmith never fetches reviews itself.</p>
    </div>
  );
}

function ResearchSection({ profile }: { profile: CompanyProfile }) {
  if (profile.research.length === 0) {
    return (
      <EmptyNote title="No research yet.">
        Company research, fit briefs and people notes you push or paste appear here and on each of this company&apos;s jobs.
      </EmptyNote>
    );
  }
  return (
    <ul className="flex flex-col">
      {profile.research.map((doc) => (
        <li key={doc.key}>
          <Link href={`/jobs/${doc.jobSlug}?tab=research&doc=${formatDocRef({ scope: "company", key: doc.key })}`} className={ROW_LINK_CLASS}>
            <FileText aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-foreground">{doc.title}</span>
              <span className="truncate text-xs text-muted-foreground">
                Updated <LocalTime value={doc.updatedAt} /> · shared with every job here
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
