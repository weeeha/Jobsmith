import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SpeakHeader, SPEAK_COLUMN } from "@/components/speak/speak-header";
import { SpeakOff } from "@/components/speak/speak-off";
import { SPEAK_COPY } from "@/lib/speak/copy";
import { speakFrame } from "@/lib/speak/frame";
import { loadListenTracks, loadSpeakCounts } from "@/lib/speak/load";
import { cn } from "cn";

export const metadata = { title: "Listen, Say it out loud" };

export default async function SpeakListenPage(props: PageProps<"/speak/listen">) {
  const { s, from, on } = await speakFrame(props.searchParams);
  if (!on) {
    return (
      <>
        <SpeakHeader current={null} counts={null} from={from} />
        <SpeakOff />
      </>
    );
  }
  const [tracks, counts] = await Promise.all([loadListenTracks(s), loadSpeakCounts(s)]);
  const c = SPEAK_COPY.listen;
  return (
    <>
      <SpeakHeader current="listen" counts={counts} from={from} />
      <main className={cn(SPEAK_COLUMN, "flex flex-col gap-5 pt-4 pb-12 md:gap-6 md:pt-6")}>
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{c.title}</h1>
          {tracks.length > 0 ? <p className="max-w-2xl text-sm text-muted-foreground">{c.lead(tracks.length)}</p> : null}
        </div>
        {tracks.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            <h2 className="text-base font-semibold">{SPEAK_COPY.emptyListen.title}</h2>
            <p className="max-w-xl text-sm text-muted-foreground">{SPEAK_COPY.emptyListen.body}</p>
            <Link href="/board" className={buttonVariants({ variant: "outline", size: "lg" })}>
              {SPEAK_COPY.openBoard}
            </Link>
          </div>
        ) : (
          <ul className="rounded-2xl bg-card shadow-lift dark:shadow-none">
            {tracks.map((t) => (
              <li key={t.href} className="border-t border-border first:border-t-0">
                <Link href={t.href} aria-label={c.open(t.title)} className="group flex items-center gap-4 px-4 py-3 text-sm">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-semibold break-words group-hover:underline group-hover:underline-offset-4">{t.title}</span>
                    <span className="text-muted-foreground">{t.job}</span>
                  </span>
                  <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">{t.questions === null ? c.pitch : c.questions(t.questions)}</span>
                  <ChevronRight aria-hidden className="size-4 flex-none text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
