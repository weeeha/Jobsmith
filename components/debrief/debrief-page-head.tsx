import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";

// The head both Debrief pages share: a way back to the job's Prep tab, the
// job it belongs to, and the page's own title.
export function DebriefPageHead(props: {
  slug: string;
  roleTitle: string;
  companyName: string;
  title: string;
  actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <header className="flex flex-col gap-2">
      <Link
        href={`/jobs/${props.slug}?tab=prep`}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        {DEBRIEF_COPY.entry.subline(props.roleTitle, props.companyName)}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl leading-7 font-semibold break-words text-foreground">{props.title}</h1>
        {props.actions}
      </div>
    </header>
  );
}
