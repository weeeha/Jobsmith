// Say it out loud's read model: every page's items, merged across the user's
// jobs, with the user's clean takes marked.
import type { Scoped } from "@/lib/db/scoped";
import type { PrepQuestionWithSource } from "@/lib/db/scoped/prep-question";
import type { SpeakItemRow } from "@/lib/db/scoped/speak-item";
import { formatDocRef } from "@/lib/artifacts/tabs";
import { sayBlock } from "@/lib/prep/gaps";
import type { ParsedBlock } from "@/lib/prep/parse";
import { toSpokenText } from "@/lib/tts/spoken";
import { longAnswerKey, speakItemKey, type SpeakKind } from "./keys";
import type { PracticePageId, SpeakPageId } from "./pages";
import { countWords, splitSentences, targetSeconds } from "./sentences";

export type PracticeItem = {
  key: string;
  text: string;
  detail: string | null;
  note: string | null;
  group: string | null;
  checked: boolean;
  targetSeconds?: number;
};

export type SourceLine = { roleTitle: string; companyName: string; slug: string; sheets: number };
export type ListenTrack = { title: string; job: string; href: string; questions: number | null };
export type SpeakCounts = Record<SpeakPageId, { total: number; clean: number }>;
export type Habit = { said: string; clean: string };

const SHEET_PAGE_KIND: Record<"words" | "phrases" | "fixes", SpeakKind> = { words: "word", phrases: "phrase", fixes: "fix" };

function jobLabel(row: { roleTitle: string; companyName: string }): string {
  return `${row.roleTitle} at ${row.companyName}`;
}

// Open jobs first, then the newest document, then the document's own order.
function bySheetRank(a: SpeakItemRow, b: SpeakItemRow): number {
  const open = Number(a.closedAt !== null) - Number(b.closedAt !== null);
  if (open !== 0) return open;
  const newest = b.sheetUpdatedAt.getTime() - a.sheetUpdatedAt.getTime();
  if (newest !== 0) return newest;
  if (a.artifactId !== b.artifactId) return a.artifactId < b.artifactId ? -1 : 1;
  return a.position - b.position;
}

function byBankRank(a: PrepQuestionWithSource, b: PrepQuestionWithSource): number {
  const open = Number(a.jobStatus === "closed") - Number(b.jobStatus === "closed");
  if (open !== 0) return open;
  const newest = b.createdAt.getTime() - a.createdAt.getTime();
  if (newest !== 0) return newest;
  if (a.artifactId !== b.artifactId) return a.artifactId < b.artifactId ? -1 : 1;
  return a.position - b.position;
}

/** The first occurrence of a key wins, so a word on two sheets shows once. */
function uniqueByKey<T extends { key: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
}

function longBlock(blocks: ParsedBlock[]): ParsedBlock | null {
  return blocks.find((b) => b.label.trim().replace(/:$/, "").trim().toLowerCase() === "long version") ?? null;
}

type Loaded = { sheet: SpeakItemRow[]; banks: PrepQuestionWithSource[]; checked: Set<string> };

async function loadAll(s: Scoped): Promise<Loaded> {
  const [sheet, banks, checked] = await Promise.all([s.speakItem.listAll(), s.prepQuestion.listAllWithSource(), s.speakCheck.listKeys()]);
  return { sheet: [...sheet].sort(bySheetRank), banks: [...banks].sort(byBankRank), checked };
}

function sheetItems(loaded: Loaded, page: "words" | "phrases" | "fixes"): PracticeItem[] {
  const kind = SHEET_PAGE_KIND[page];
  return uniqueByKey(
    loaded.sheet
      .filter((row) => row.kind === kind)
      .map((row) => ({
        key: row.itemKey,
        text: row.text,
        detail: row.detail,
        note: row.note,
        group: row.groupName,
        checked: loaded.checked.has(row.itemKey),
      })),
  );
}

function sentenceItems(loaded: Loaded): PracticeItem[] {
  const items: PracticeItem[] = [];
  for (const q of loaded.banks) {
    const block = sayBlock(q.blocks);
    if (block === null) continue;
    const group = `${q.title}, ${jobLabel(q)}`;
    for (const sentence of splitSentences(block.text)) {
      const key = speakItemKey("sentence", sentence);
      items.push({ key, text: sentence, detail: null, note: null, group, checked: loaded.checked.has(key) });
    }
  }
  return uniqueByKey(items);
}

function longItems(loaded: Loaded): PracticeItem[] {
  const items: PracticeItem[] = [];
  for (const q of loaded.banks) {
    const block = longBlock(q.blocks);
    if (block === null) continue;
    const text = toSpokenText(block.text);
    if (text === "") continue;
    const key = longAnswerKey(q.questionKey);
    items.push({
      key,
      text,
      detail: q.question,
      note: null,
      group: `${q.title}, ${jobLabel(q)}`,
      checked: loaded.checked.has(key),
      targetSeconds: targetSeconds(countWords(block.text)),
    });
  }
  return uniqueByKey(items);
}

function practiceItems(loaded: Loaded, page: PracticePageId): PracticeItem[] {
  if (page === "sentences") return sentenceItems(loaded);
  if (page === "long") return longItems(loaded);
  return sheetItems(loaded, page);
}

/** Where Words, Phrases and Fixes come from: the top-ranked sheet, and how many sheets there are. */
function sourceLine(loaded: Loaded): SourceLine | null {
  const top = loaded.sheet[0];
  if (top === undefined) return null;
  const sheets = new Set(loaded.sheet.map((row) => row.artifactId)).size;
  return { roleTitle: top.roleTitle, companyName: top.companyName, slug: top.slug, sheets };
}

export async function loadPractice(s: Scoped, page: PracticePageId): Promise<{ items: PracticeItem[]; source: SourceLine | null }> {
  const loaded = await loadAll(s);
  return { items: practiceItems(loaded, page), source: sourceLine(loaded) };
}

export async function loadSource(s: Scoped): Promise<SourceLine | null> {
  return sourceLine(await loadAll(s));
}

/** Every question bank or call card with questions, and every pitch: open jobs first, then newest. */
export async function loadListenTracks(s: Scoped): Promise<ListenTrack[]> {
  const [banks, pitches] = await Promise.all([s.prepQuestion.listAllWithSource(), s.artifact.listLatestPitchesWithJob()]);
  type Ranked = ListenTrack & { closed: boolean; at: number };
  const byDoc = new Map<string, Ranked>();
  for (const q of banks) {
    const id = `${q.opportunityId}:${q.artifactKey}`;
    const found = byDoc.get(id);
    if (found !== undefined) {
      found.questions = (found.questions ?? 0) + 1;
      continue;
    }
    byDoc.set(id, {
      title: q.title,
      job: jobLabel(q),
      href: `/jobs/${q.slug}/listen?doc=${encodeURIComponent(formatDocRef({ scope: "opportunity", key: q.artifactKey }))}`,
      questions: 1,
      closed: q.jobStatus === "closed",
      at: q.createdAt.getTime(),
    });
  }
  const tracks: Ranked[] = [...byDoc.values()];
  for (const p of pitches) {
    tracks.push({
      title: p.title,
      job: jobLabel(p),
      href: `/jobs/${p.slug}/listen?doc=${encodeURIComponent(formatDocRef({ scope: "opportunity", key: p.key }))}`,
      questions: null,
      closed: p.jobStatus === "closed",
      at: p.createdAt.getTime(),
    });
  }
  tracks.sort((a, b) => Number(a.closed) - Number(b.closed) || b.at - a.at || a.title.localeCompare(b.title));
  return tracks.map(({ title, job, href, questions }) => ({ title, job, href, questions }));
}

export async function loadSpeakCounts(s: Scoped): Promise<SpeakCounts> {
  const [loaded, tracks] = await Promise.all([loadAll(s), loadListenTracks(s)]);
  const count = (items: PracticeItem[]) => ({ total: items.length, clean: items.filter((i) => i.checked).length });
  return {
    listen: { total: tracks.length, clean: 0 },
    words: count(sheetItems(loaded, "words")),
    phrases: count(sheetItems(loaded, "phrases")),
    fixes: count(sheetItems(loaded, "fixes")),
    sentences: count(sentenceItems(loaded)),
    long: count(longItems(loaded)),
  };
}

/** The first fixes on the sheet, for Start's "Habits to listen for". */
export async function loadHabits(s: Scoped, n = 3): Promise<Habit[]> {
  const loaded = await loadAll(s);
  return sheetItems(loaded, "fixes")
    .slice(0, n)
    .map((item) => ({ said: item.detail ?? "", clean: item.text }));
}
