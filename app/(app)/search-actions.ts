"use server";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { buildSearchIndex, type SearchIndex } from "@/lib/search";

// The signed-in user's jobs and companies, names only, for the search popup.
// It takes no input: the user comes from the session and every read is scoped to them.
export async function loadSearchIndexAction(): Promise<SearchIndex> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const [companies, jobs] = await Promise.all([s.company.list(), s.opportunity.listSummaries("all")]);
  return buildSearchIndex(companies, jobs);
}
