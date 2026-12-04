import Link from "next/link";
import { Mic } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { SpeakCounts } from "@/lib/speak/load";
import { PRACTICE_PAGE_IDS, speakHref } from "@/lib/speak/pages";

export const SPEAK_LIBRARY_COPY = {
  title: "Say it out loud",
  line: "Practise words, phrases and answers out loud.",
  counts: (clean: number, total: number) => `${clean} of ${total} lines clean`,
  open: "Open",
  openLabel: "Open Say it out loud",
} as const;

/** Lines across the five practice pages; Listen plays tracks, it has no lines. */
export function lineTotals(counts: SpeakCounts): { clean: number; total: number } {
  return PRACTICE_PAGE_IDS.reduce(
    (acc, id) => ({ clean: acc.clean + counts[id].clean, total: acc.total + counts[id].total }),
    { clean: 0, total: 0 },
  );
}

export function SpeakLibraryCard({ counts }: { counts: SpeakCounts }) {
  const c = SPEAK_LIBRARY_COPY;
  const { clean, total } = lineTotals(counts);
  return (
    <section
      aria-labelledby="speak-library-title"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border bg-card px-4 py-3"
    >
      <Mic aria-hidden className="size-4 flex-none text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id="speak-library-title" className="text-sm font-semibold text-foreground">
          {c.title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {c.line} <span className="tabular-nums">{c.counts(clean, total)}</span>
        </p>
      </div>
      <Link href={speakHref(null, "/library")} aria-label={c.openLabel} className={buttonVariants({ variant: "outline" })}>
        {c.open}
      </Link>
    </section>
  );
}
