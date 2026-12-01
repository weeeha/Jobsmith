// One [merge] line per merge: company ids and counts, never names or text.
export function logMerge(
  requestId: string,
  ids: { sourceId: string; targetId: string },
  counts: { jobs: number; people: number; combinedPeople: number; documents: number; feedItems: number },
): void {
  console.info(
    "[merge]",
    JSON.stringify({
      requestId,
      source: ids.sourceId,
      target: ids.targetId,
      jobs: counts.jobs,
      people: counts.people,
      combined: counts.combinedPeople,
      documents: counts.documents,
      feed: counts.feedItems,
    }),
  );
}
