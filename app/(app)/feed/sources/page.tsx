import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { AddSourceDialog } from "@/components/feed/add-source-dialog";
import { SourceList } from "@/components/feed/source-list";
import { searchKeyFor } from "@/lib/feed/deps";
import { loadSourcesView } from "@/lib/feed/sources-view";

// Adding a source runs its first scan inside the action.
export const maxDuration = 60;

export default async function FeedSourcesPage() {
  const user = await requireUser();
  const rows = await loadSourcesView(scopedFor(user.id));
  return (
    <div className="page-column flex flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-48 flex-1">
          <p className="text-sm text-muted-foreground">
            <Link href="/feed" className="underline-offset-4 hover:underline">
              Feed
            </Link>
          </p>
          <h1 className="text-xl leading-7 font-semibold">Sources</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Tracked companies, job boards and feeds that fill your Feed.</p>
        </div>
        <AddSourceDialog canSearch={searchKeyFor(user.email) !== null} />
      </header>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Track a company or add a job board to see new roles here.</p>
      ) : (
        <SourceList rows={rows} />
      )}
    </div>
  );
}
