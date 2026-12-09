import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { SpeakHeader, SPEAK_COLUMN } from "@/components/speak/speak-header";
import { SpeakOff } from "@/components/speak/speak-off";
import { SPEAK_COPY } from "@/lib/speak/copy";
import { speakFrame } from "@/lib/speak/frame";
import { loadHabits, loadSource, loadSpeakCounts } from "@/lib/speak/load";
import { SPEAK_PAGES, speakHref, speakPageLabel } from "@/lib/speak/pages";
import { cn } from "cn";

export const metadata = { title: "Say it out loud" };

const LINK = "underline decoration-border-hover underline-offset-4 hover:decoration-current";

export default async function SpeakStartPage(props: PageProps<"/speak">) {
  const { s, from, on } = await speakFrame(props.searchParams);
  if (!on) {
    return (
      <>
        <SpeakHeader current={null} counts={null} from={from} />
        <SpeakOff />
      </>
    );
  }
  const [counts, source, habits] = await Promise.all([loadSpeakCounts(s), loadSource(s), loadHabits(s, 3)]);
  const r = SPEAK_COPY.routine;
  return (
    <>
      <SpeakHeader current="start" counts={counts} from={from} />
      <main className={cn(SPEAK_COLUMN, "pt-4 pb-12 md:pt-6")}>
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold">{r.title}</h1>
              <p className="max-w-2xl text-sm text-muted-foreground">{r.lead}</p>
            </div>
            <ol aria-label={r.label} className="rounded-2xl bg-card shadow-lift dark:shadow-none">
              {r.steps.map((step, i) => (
                <li key={step.page} className="flex gap-3 border-t border-border px-4 py-3 text-sm first:border-t-0">
                  <span className="w-4 flex-none font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-baseline gap-3">
                      <Link href={speakHref(step.page, from)} className={cn("min-w-0 flex-1 font-semibold", LINK)}>
                        {speakPageLabel(step.page)}
                      </Link>
                      <span className="text-xs tabular-nums text-muted-foreground">{r.minutes}</span>
                    </div>
                    <p className="max-w-prose text-muted-foreground">{step.line}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Link href={speakHref("words", from, { view: "one", i: "1" })} className={buttonVariants({ size: "lg" })}>
                {r.startWords}
              </Link>
              <p className="text-xs text-muted-foreground">{r.startWordsNote}</p>
            </div>
            <section aria-labelledby="speak-pages" className="flex flex-col gap-3 pt-4">
              <h2 id="speak-pages" className="text-base font-semibold">
                {SPEAK_COPY.pages}
              </h2>
              <ul className="border-t border-border-hover">
                {SPEAK_PAGES.map((p) => (
                  <li key={p.id} className="border-b border-border-hover">
                    <Link href={speakHref(p.id, from)} className="group flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-sm md:flex-nowrap">
                      <span className="flex-1 font-semibold group-hover:underline group-hover:underline-offset-4 md:w-36 md:flex-none">{p.label}</span>
                      <span className="order-last basis-full text-muted-foreground md:order-none md:basis-auto md:flex-1">{SPEAK_COPY.pageLines[p.id]}</span>
                      <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                        {p.id === "listen" ? SPEAK_COPY.tracks(counts.listen.total) : SPEAK_COPY.cleanOf(counts[p.id].clean, counts[p.id].total)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {source !== null ? (
                  <>
                    {SPEAK_COPY.sourceStart("").before}
                    <Link href={`/jobs/${source.slug}?tab=prep`} className={cn("text-foreground", LINK)}>
                      {SPEAK_COPY.sourceSheet}
                    </Link>
                    {SPEAK_COPY.sourceStart(`${source.roleTitle} at ${source.companyName}`).after}{" "}
                  </>
                ) : null}
                {SPEAK_COPY.sourceBanks}
              </p>
            </section>
          </div>
          {habits.length > 0 ? (
            <aside aria-labelledby="speak-habits" className="flex flex-col gap-4 lg:w-80 lg:flex-none">
              <h2 id="speak-habits" className="text-base font-semibold">
                {SPEAK_COPY.habits.title}
              </h2>
              <p className="max-w-prose text-sm text-muted-foreground">{SPEAK_COPY.habits.lead(habits.length)}</p>
              <ul className="text-sm">
                {habits.map((h) => (
                  <li key={h.clean} className="border-t border-border-hover py-3 last:border-b">
                    <dl className="flex flex-col gap-1">
                      <div className="flex gap-2">
                        <dt className="w-14 flex-none text-xs leading-5 text-muted-foreground">{SPEAK_COPY.habits.said}</dt>
                        <dd className="min-w-0 text-muted-foreground">{h.said}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="w-14 flex-none text-xs leading-5 text-muted-foreground">{SPEAK_COPY.habits.clean}</dt>
                        <dd className="min-w-0 font-medium">{h.clean}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                <Link href={speakHref("fixes", from)} className={cn("text-foreground", LINK)}>
                  {SPEAK_COPY.habits.all(counts.fixes.total)}
                </Link>
              </p>
            </aside>
          ) : null}
        </div>
      </main>
    </>
  );
}
