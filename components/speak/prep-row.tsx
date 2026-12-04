import Link from "next/link";
import { Mic } from "lucide-react";
import { BankWarnings } from "@/components/prep/bank-warnings";
import { buttonVariants } from "@/components/ui/button";
import type { JobSheet } from "@/lib/speak/job-sheets";
import { speakHref } from "@/lib/speak/pages";

export const SPEAK_PREP_COPY = {
  heading: "Say it out loud",
  noSheet: "Words, phrases and answers from every job, practised out loud.",
  open: "Practise out loud",
} as const;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function sheetSummary(sheet: JobSheet): string {
  return [plural(sheet.words, "word", "words"), plural(sheet.phrases, "phrase", "phrases"), plural(sheet.fixes, "fix", "fixes")].join(", ");
}

/** The Prep tab's way into Say it out loud: this job's sheets, then one link. */
export function SpeakPrepRow({ slug, sheets }: { slug: string; sheets: JobSheet[] }) {
  const c = SPEAK_PREP_COPY;
  return (
    <section aria-labelledby="speak-prep-heading" className="flex flex-col gap-2">
      <h3 id="speak-prep-heading" className="text-sm font-medium text-muted-foreground">
        {c.heading}
      </h3>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 well p-4">
        <Mic aria-hidden className="mt-0.5 size-4 flex-none text-muted-foreground" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {sheets.length === 0 ? (
            <p className="text-sm text-muted-foreground">{c.noSheet}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {sheets.map((sheet) => (
                <li key={sheet.key} className="flex min-w-0 flex-col gap-0.5">
                  <p className="min-w-0 break-words text-sm">
                    <span className="font-medium text-foreground">{sheet.title}</span>
                    <span className="text-muted-foreground">{`: ${sheetSummary(sheet)}`}</span>
                  </p>
                  <BankWarnings warnings={sheet.warnings} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <Link href={speakHref(null, `/jobs/${slug}?tab=prep`)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {c.open}
        </Link>
      </div>
    </section>
  );
}
