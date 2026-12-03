import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";

import { EmptyLine, LinkCard } from "@/components/me/section-card";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MeDoc } from "@/lib/me/doc";
import type { MePageData } from "@/lib/me/load";
import { cn } from "@/lib/utils";

type StrengthsData = MePageData["strengths"];

/** The one bar colour of the Reports bars: a share of a grid-coloured track, the number beside it. */
function Meter({ share, label, hidden }: { share: number; label: string; hidden?: string }) {
  const width = Math.max(0, Math.min(100, share));
  return (
    <div className="flex min-w-0 items-center gap-2 md:min-w-28">
      <span aria-hidden="true" className="h-2 min-w-12 flex-1 overflow-hidden rounded-sm bg-chart-grid">
        <span className="block h-full w-[var(--share)] rounded-sm bg-chart-1" style={{ "--share": `${width}%` } as CSSProperties} />
      </span>
      <span aria-hidden={hidden ? true : undefined} className="text-xs whitespace-nowrap text-muted-foreground md:min-w-26">
        {label}
      </span>
      {hidden ? <span className="sr-only">{hidden}</span> : null}
    </div>
  );
}

function BlockCard({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <Card role="region" aria-labelledby={id}>
      <CardHeader className="flex items-center justify-between gap-3">
        <CardTitle>
          <h2 id={id} className="text-sm font-semibold">
            {title}
          </h2>
        </CardTitle>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonVariants({ variant: "outline" })}>
      {children}
    </Link>
  );
}

const th = "py-2 pe-3 text-start text-xs font-normal whitespace-nowrap text-muted-foreground";
const cell = "border-t py-2 pe-3 align-middle";

function PrepBlock({ data }: { data: StrengthsData }) {
  const title = "Which prep sections are shakiest";
  if (data.marked === 0) {
    return (
      <BlockCard id="me-prep" title={title}>
        <EmptyLine text="No prep marks yet. Mark questions solid, okay or shaky while you drill in Library, and the shakiest sections show here with a drill for each.">
          <LinkButton href="/library">Open Library</LinkButton>
        </EmptyLine>
      </BlockCard>
    );
  }
  return (
    <BlockCard id="me-prep" title={title} note={`${data.marked} of ${data.questions} questions marked`}>
      <table className="w-full border-collapse text-sm tabular-nums">
        <caption className="caption-bottom max-w-prose pt-3 text-start text-xs text-muted-foreground">
          From your marks in Library prep. A section&apos;s bar is its share of shaky questions.
        </caption>
        <thead>
          <tr>
            <th scope="col" className={th}>Section</th>
            <th scope="col" className={cn(th, "text-end max-md:hidden")}>Questions</th>
            <th scope="col" className={cn(th, "text-end max-md:hidden")}>Solid</th>
            <th scope="col" className={cn(th, "text-end max-md:hidden")}>Okay</th>
            <th scope="col" className={cn(th, "text-end max-md:hidden")}>Shaky</th>
            <th scope="col" className={cn(th, "text-end max-md:hidden")}>Not marked</th>
            <th scope="col" className={th}><span className="sr-only">Shaky share</span></th>
            <th scope="col" className={cn(th, "pe-0")}><span className="sr-only">Drill</span></th>
          </tr>
        </thead>
        <tbody>
          {data.prep.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={cn(cell, "text-start font-medium")}>{row.section}</th>
              <td className={cn(cell, "text-end max-md:hidden")}>{row.total}</td>
              <td className={cn(cell, "text-end max-md:hidden")}>{row.solid}</td>
              <td className={cn(cell, "text-end max-md:hidden")}>{row.okay}</td>
              <td className={cn(cell, "text-end max-md:hidden")}>{row.shaky}</td>
              <td className={cn(cell, "text-end max-md:hidden")}>{row.unmarked}</td>
              <td className={cell}>
                <Meter share={row.total === 0 ? 0 : (row.shaky / row.total) * 100} label={`${row.shaky} of ${row.total} shaky`} />
              </td>
              <td className={cn(cell, "w-px pe-0 whitespace-nowrap")}>
                {row.drillHref ? (
                  <Link
                    href={row.drillHref}
                    aria-label={`Drill this section, ${row.section}`}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-md:h-10")}
                  >
                    Drill<span className="max-md:hidden">&nbsp;this section</span>
                  </Link>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </BlockCard>
  );
}

function PostingsBlock({ me, data }: { me: MeDoc; data: StrengthsData }) {
  const title = "How often saved postings ask for your skills";
  const { rows, none, jobs } = data.postings;
  if (me.skills.every((g) => g.skills.length === 0)) {
    return (
      <BlockCard id="me-postings" title={title}>
        <EmptyLine text="No skills listed yet. Add skills, and each one shows how many saved postings name it.">
          <LinkButton href="/me?tab=skills">Add skills</LinkButton>
        </EmptyLine>
      </BlockCard>
    );
  }
  if (jobs === 0) {
    return (
      <BlockCard id="me-postings" title={title}>
        <EmptyLine text="No saved postings yet. Save a job with its posting text, and each skill shows how many postings name it.">
          <LinkButton href="/board">Open Board</LinkButton>
        </EmptyLine>
      </BlockCard>
    );
  }
  return (
    <BlockCard id="me-postings" title={title}>
      {rows.length > 0 ? (
        <table className="w-full border-collapse text-sm tabular-nums">
          <caption className="caption-bottom max-w-prose pt-3 text-start text-xs text-muted-foreground">
            Counted in the {jobs} saved jobs&apos; postings, where the posting names the skill.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={th}>Skill</th>
              <th scope="col" className={cn(th, "pe-0")}>Postings that name it</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.skill}>
                <th scope="row" className={cn(cell, "text-start font-medium")}>{row.skill}</th>
                <td className={cn(cell, "pe-0")}>
                  <Meter share={jobs === 0 ? 0 : (row.count / jobs) * 100} label={`${row.count} of ${jobs}`} hidden={`${row.count} out of ${jobs} saved jobs`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {none.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          <b className="font-medium text-foreground">In no saved posting:</b> {none.join(", ")}.
        </p>
      ) : null}
    </BlockCard>
  );
}

const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const jobTitle = (job: { roleTitle: string; companyName: string }) => (job.companyName ? `${job.roleTitle}, ${job.companyName}` : job.roleTitle);

function FitBlock({ data }: { data: StrengthsData }) {
  const title = "Gaps fit scoring found in your last 5 scored jobs";
  if (data.fit.length === 0) {
    return (
      <BlockCard id="me-fit" title={title}>
        <EmptyLine text="No scored jobs yet. A job gets a fit score when you score it from its page or the Board, and its gaps show here with the job.">
          <LinkButton href="/board">Open Board</LinkButton>
        </EmptyLine>
      </BlockCard>
    );
  }
  return (
    <BlockCard id="me-fit" title={title}>
      <p className="max-w-prose text-muted-foreground">As the fit score wrote them. Open a job to see its whole score.</p>
      <ol className="flex flex-col">
        {data.fit.map((job) => (
          <li key={job.slug} className="relative flex flex-col gap-1 rounded-md border-t py-3 first:border-t-0 first:pt-0 last:pb-0 has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <h3 className="min-w-0 text-sm font-medium">
                <Link href={`/jobs/${job.slug}`} className="underline decoration-transparent underline-offset-3 outline-none after:absolute after:inset-0 hover:decoration-current">
                  {jobTitle(job)}
                </Link>
              </h3>
              <span className="text-xs whitespace-nowrap text-muted-foreground">
                Fit {job.score}, scored {day.format(job.scoredAt)}
              </span>
            </div>
            {job.cons.length > 0 ? (
              <ul className="flex max-w-prose list-disc flex-col gap-0.5 ps-4.5 marker:text-text-tertiary">
                {job.cons.map((con, i) => (
                  <li key={i}>{con}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </BlockCard>
  );
}

/** The Strengths and gaps tab: the prep table full width, postings and fit scoring side by side. */
export function StrengthsTab({ me, data }: { me: MeDoc; data: StrengthsData }) {
  return (
    <div className="flex flex-col gap-4">
      <PrepBlock data={data} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <PostingsBlock me={me} data={data} />
        <FitBlock data={data} />
      </div>
    </div>
  );
}

/** Three lines on the Profile tab, each only when there is something behind it. The whole card opens the tab. */
export function StrengthsSummaryCard({ data }: { data: StrengthsData }) {
  const shaky = data.prep.find((row) => row.shaky > 0);
  const top = data.postings.rows[0];
  const gap = data.fit.find((job) => job.cons.length > 0);
  const lines: { key: string; label: string; text: string }[] = [];
  if (shaky) lines.push({ key: "prep", label: "Shakiest prep section", text: `${shaky.section}, ${shaky.shaky} of ${shaky.total} questions shaky` });
  if (top) lines.push({ key: "post", label: "Most asked of your skills", text: `${top.skill}, in ${top.count} of ${data.postings.jobs} saved postings` });
  if (gap) lines.push({ key: "gap", label: "Latest gap from fit scoring", text: `${gap.cons[0].replace(/\.$/, "")}. ${jobTitle(gap)}` });
  return (
    <LinkCard title="Strengths and gaps" href="/me?tab=gaps">
      {lines.length === 0 ? (
        <p className="text-muted-foreground">Fills in from your prep marks, your saved jobs and their fit scores. Nothing to show yet.</p>
      ) : (
        <ul className="flex flex-col">
          {lines.map((line) => (
            <li key={line.key} className="flex flex-col gap-0.5 border-t py-2 first:border-t-0 first:pt-0 last:pb-0">
              <span className="text-xs text-muted-foreground">{line.label}</span>
              <span>{line.text}</span>
            </li>
          ))}
        </ul>
      )}
    </LinkCard>
  );
}
