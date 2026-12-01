import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { sortCards } from "@/lib/board/sort";
import { Board } from "@/components/board/board";
import { JobsHeader } from "@/components/jobs/jobs-header";
import { boardHint, jobSetFrom } from "@/lib/jobs/views";
import { PhoneBoard } from "@/components/board/phone-board";
import { AddJobSlot, AddJobSlotProvider } from "@/components/board/add-job-slot";
import { ClosedList } from "@/components/board/closed-list";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { ScoringRefresh } from "@/components/fit/use-scoring-refresh";
import { cardFit, type CardFit } from "@/lib/fit/board";
import { getPreferences } from "@/lib/preferences/save";
import { getActivePack } from "@/lib/packs/active";
import { vocabularyOf, visibleKinds } from "@/lib/packs/vocabulary";

// Sets the timeout of this page's own server actions (the Next 16
// docs on page-level maxDuration). addJob's worst path - an ATS or page
// fetch timing out at 8s, then a 15s extraction call - is about 23s, well
// past the framework's default.
export const maxDuration = 60;

export default async function BoardPage(props: PageProps<"/board">) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const addFromLink = searchParams.add === "1";
  const view = jobSetFrom(searchParams.view);
  const s = scopedFor(user.id);
  const vocabulary = vocabularyOf((await getActivePack(s)).pack);
  const nowIso = new Date().toISOString();
  const companyNames = (await s.company.list()).map((c) => c.name);
  const activeCards = view === "active" ? sortCards(await s.opportunity.listBoard()) : [];
  // Bands and hard filters read the preferences as they are now; nothing
  // about them is stored on the job.
  const preferences = await getPreferences(s);
  const fits: Record<string, CardFit> = Object.fromEntries(
    activeCards.map((card) => [card.id, cardFit(card, preferences, new Date(nowIso))]),
  );

  return (
    <AddJobSlotProvider>
      <div className="px-4 pt-5 pb-6 md:flex md:flex-1 md:flex-col md:px-6">
        {/* The header every job view shares: "Jobs" with the Board's key
            hint, the view switch, the Active and Closed switch, then Add
            job. The boards render their own Add job button into AddJobSlot;
            it is empty in the Closed view and on an empty board, whose empty
            state carries the button instead. */}
        <JobsHeader
          view="board"
          set={view}
          hint={boardHint(visibleKinds(vocabulary).length)}
          action={<AddJobSlot className="shrink-0" />}
        />
        {view === "closed" ? (
          <ClosedList cards={await s.opportunity.listClosed()} />
        ) : (
          <>
            <Board cards={activeCards} fits={fits} nowIso={nowIso} companyNames={companyNames} vocabulary={vocabulary} initialAddOpen={addFromLink} />
            <PhoneBoard cards={activeCards} fits={fits} nowIso={nowIso} companyNames={companyNames} vocabulary={vocabulary} initialAddOpen={addFromLink} />
            <ScoringRefresh active={Object.values(fits).some((fit) => fit.scoring)} />
          </>
        )}
        <RefreshOnFocus />
      </div>
    </AddJobSlotProvider>
  );
}
