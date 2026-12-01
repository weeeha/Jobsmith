import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { sortCards } from "@/lib/board/sort";
import { Board, BoardViewSwitch } from "@/components/board/board";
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
  const view = searchParams.view === "closed" ? "closed" : "active";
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
        {/* One header row: title and key hint, the Active and Closed switch,
            then Add job. The boards render their own Add job button into
            AddJobSlot; it is empty in the Closed view and on an empty board,
            whose empty state carries the button instead. On a phone the
            switch wraps to its own line under the title. */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-50 flex-1">
            <h1 className="text-xl leading-7 font-semibold">Board</h1>
            <p className="mt-0.5 hidden text-xs text-muted-foreground md:block">Keys 1 to {visibleKinds(vocabulary).length} move the focused job. C closes it.</p>
          </div>
          <div className="order-last w-full md:order-none md:w-auto">
            <BoardViewSwitch view={view} />
          </div>
          <AddJobSlot className="shrink-0" />
        </div>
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
