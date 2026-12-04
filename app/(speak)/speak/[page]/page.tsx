import Link from "next/link";
import { notFound } from "next/navigation";
import { PracticeView } from "@/components/speak/practice-view";
import { SpeakHeader } from "@/components/speak/speak-header";
import { SpeakOff } from "@/components/speak/speak-off";
import { getPrepSettings } from "@/lib/prep/settings";
import { SPEAK_COPY } from "@/lib/speak/copy";
import { firstParam, speakFrame } from "@/lib/speak/frame";
import { loadPractice, loadSpeakCounts } from "@/lib/speak/load";
import { isPracticePage, speakPageLabel } from "@/lib/speak/pages";

export async function generateMetadata(props: PageProps<"/speak/[page]">) {
  const { page } = await props.params;
  return { title: isPracticePage(page) ? `${speakPageLabel(page)}, Say it out loud` : "Say it out loud" };
}

export default async function SpeakPracticePage(props: PageProps<"/speak/[page]">) {
  const { page } = await props.params;
  if (!isPracticePage(page)) notFound();
  const { s, params, from, on } = await speakFrame(props.searchParams);
  if (!on) {
    return (
      <>
        <SpeakHeader current={null} counts={null} from={from} />
        <SpeakOff />
      </>
    );
  }
  const [{ items, source }, counts, settings] = await Promise.all([loadPractice(s, page), loadSpeakCounts(s), getPrepSettings(s)]);
  const view = firstParam(params.view) === "one" ? "one" : "list";
  const parsed = Number.parseInt(firstParam(params.i) ?? "1", 10);
  const index = Number.isFinite(parsed) ? parsed : 1;
  const fromSheet = page === "words" || page === "phrases" || page === "fixes";
  const line =
    fromSheet && source !== null ? (
      <p className="text-xs text-muted-foreground">
        {SPEAK_COPY.sourcePage("").before}
        <Link
          href={`/jobs/${source.slug}?tab=prep`}
          className="text-foreground underline decoration-border-hover underline-offset-4 hover:decoration-current"
        >
          {SPEAK_COPY.sourceSheet}
        </Link>
        {SPEAK_COPY.sourcePage(`${source.roleTitle} at ${source.companyName}`).after}
      </p>
    ) : !fromSheet ? (
      <p className="text-xs text-muted-foreground">{SPEAK_COPY.sourceBanksPage}</p>
    ) : null;
  return (
    <>
      <SpeakHeader current={page} counts={counts} from={from} />
      <PracticeView
        // Keyed on the mode only: a tick refreshes the page, and the take and shuffle must survive it.
        key={view}
        page={page}
        label={speakPageLabel(page)}
        items={items}
        view={view}
        index={index}
        from={from}
        voice={settings.browserVoices.candidate}
        source={line}
      />
    </>
  );
}
