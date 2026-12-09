"use server";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { isSpeakOn } from "@/lib/prep/settings";
import { buildSearchIndex, type SearchIndex } from "@/lib/search";
import { speakSearchPages } from "@/lib/speak/pages";

// The signed-in user's jobs and companies, names only, for the search popup,
// plus the Say it out loud pages while that module is on.
// It takes no input: the user comes from the session and every read is scoped to them.
export async function loadSearchIndexAction(): Promise<SearchIndex> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const [companies, jobs, speakOn] = await Promise.all([s.company.list(), s.opportunity.listSummaries("all"), isSpeakOn(s)]);
  return buildSearchIndex(companies, jobs, speakOn ? speakSearchPages() : []);
}
