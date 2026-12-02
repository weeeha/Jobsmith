import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { LIBRARY_COPY } from "@/lib/library/copy";
import { NewItemDialog } from "@/components/library/new-item-dialog";
import { LibraryFilters } from "@/components/library/library-filters";
import { LibraryList } from "@/components/library/library-list";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { listLibrary } from "@/lib/library/items";
import { parseLibraryQuery } from "@/lib/library/query";
import { usedInJobs } from "@/lib/library/usage";
import { SpeakLibraryCard } from "@/components/speak/library-card";
import { isSpeakOn } from "@/lib/prep/settings";
import { loadSpeakCounts } from "@/lib/speak/load";

// A server component: the filters are a GET form, so every filter is a URL.
export default async function LibraryPage(props: PageProps<"/library">) {
  const user = await requireUser();
  const query = parseLibraryQuery(await props.searchParams);
  const s = scopedFor(user.id);
  const rows = await listLibrary(s, query);
  const keys = rows.flatMap((r) => (r.questionKey === null ? [] : [r.questionKey]));
  const [used, speakOn] = await Promise.all([usedInJobs(s, keys), isSpeakOn(s)]);
  const speakCounts = speakOn ? await loadSpeakCounts(s) : null;
  const filtered = Boolean(query.q || query.kind || query.tag || query.includeArchived);

  return (
    <div className="page-column flex flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl leading-7 font-semibold">Library</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/library/quick-fire" className={buttonVariants({ variant: "outline" })}>
            {LIBRARY_COPY.quickFire}
          </Link>
          <Link href="/library/drill" className={buttonVariants({ variant: "outline" })}>
            {LIBRARY_COPY.drill}
          </Link>
          <NewItemDialog />
        </div>
      </div>
      {speakCounts !== null ? <SpeakLibraryCard counts={speakCounts} /> : null}
      <LibraryFilters q={query.q} kind={query.kind} tag={query.tag} includeArchived={query.includeArchived === true} />
      <LibraryList rows={rows} used={used} filtered={filtered} />
    </div>
  );
}
