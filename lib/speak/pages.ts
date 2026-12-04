export const SPEAK_PAGES = [
  { id: "listen", label: "Listen" },
  { id: "words", label: "Words" },
  { id: "phrases", label: "Phrases" },
  { id: "fixes", label: "Fixes" },
  { id: "sentences", label: "Sentences" },
  { id: "long", label: "Long answers" },
] as const;
export type SpeakPageId = (typeof SPEAK_PAGES)[number]["id"];
export type PracticePageId = Exclude<SpeakPageId, "listen">;
export const PRACTICE_PAGE_IDS = SPEAK_PAGES.filter((p) => p.id !== "listen").map((p) => p.id) as PracticePageId[];
export const SPEAK_NAME = "Say it out loud";

export function isPracticePage(value: string): value is PracticePageId {
  return (PRACTICE_PAGE_IDS as string[]).includes(value);
}

export function speakPageLabel(id: SpeakPageId): string {
  return SPEAK_PAGES.find((p) => p.id === id)!.label;
}

/** A module address that carries where the user came from, so Close can go back there. */
export function speakHref(page: SpeakPageId | null, from: string | null, extra: Record<string, string> = {}): string {
  const path = page === null ? "/speak" : `/speak/${page}`;
  const params = new URLSearchParams();
  if (from !== null) params.set("from", from);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const query = params.toString();
  return query === "" ? path : `${path}?${query}`;
}

/** The search popup's entries while the module is on: Start, then each page. */
export function speakSearchPages(): { id: string; label: string; href: string }[] {
  return [
    { id: "speak", label: SPEAK_NAME, href: speakHref(null, "/library") },
    ...SPEAK_PAGES.map((p) => ({ id: `speak-${p.id}`, label: `${p.label}, ${SPEAK_NAME}`, href: speakHref(p.id, "/library") })),
  ];
}
