import type { PracticePageId, SpeakPageId } from "./pages";

type Noun = { one: string; many: string };

const NOUNS: Record<PracticePageId, Noun> = {
  words: { one: "word", many: "words" },
  phrases: { one: "phrase", many: "phrases" },
  fixes: { one: "fix", many: "fixes" },
  sentences: { one: "sentence", many: "sentences" },
  long: { one: "answer", many: "answers" },
};

const FROM_SHEET: Record<PracticePageId, boolean> = { words: true, phrases: true, fixes: true, sentences: false, long: false };

function n(count: number, noun: Noun): string {
  return `${count} ${count === 1 ? noun.one : noun.many}`;
}

export const SPEAK_COPY = {
  name: "Say it out loud",
  close: "Close",
  closeLabel: "Close, back to the page you came from",
  tabsLabel: "Say it out loud pages",
  start: "Start",
  pageLines: {
    listen: "Your question banks read aloud, answer after question.",
    words: "Words to stress right, from your speaking sheet.",
    phrases: "Lines to open, bridge, finish and rescue an answer.",
    fixes: "What you said, next to the clean version.",
    sentences: "Every answer in your question banks, a sentence at a time.",
    long: "Full answers, each with a target time.",
  } satisfies Record<SpeakPageId, string>,
  routine: {
    title: "A ten-minute routine",
    lead: "Say each line out loud, record a take, play it back, and tick the ones you said cleanly. Takes stay in this browser; ticks are saved to your account.",
    label: "Ten-minute routine",
    minutes: "2 min",
    steps: [
      { page: "words", line: "Hear each word, then say it twice. Tick the ones that came out clean." },
      { page: "phrases", line: "Say the openers and bridges until they come without thinking." },
      { page: "fixes", line: "Read what you said before, then say the clean version three times." },
      { page: "sentences", line: "Pick one question bank. Record it, play it back, tick the clean lines." },
      { page: "long", line: "Record one long answer and compare its length with the target time." },
    ] satisfies { page: PracticePageId; line: string }[],
    startWords: "Start with Words",
    startWordsNote: "Opens the first word, one per screen.",
  },
  pages: "Pages",
  tracks: (count: number) => `${count} ${count === 1 ? "track" : "tracks"}`,
  cleanOf: (clean: number, total: number) => `${clean} of ${total} clean`,
  sourceSheet: "speaking sheet",
  sourceStart: (job: string) => ({ before: "Words, Phrases and Fixes come from the ", after: ` on ${job}.` }),
  sourceBanks: "Sentences, Long answers and Listen come from your question banks.",
  sourcePage: (job: string) => ({ before: "From the ", after: ` on ${job}.` }),
  sourceBanksPage: "From your question banks.",
  habits: {
    title: "Habits to listen for",
    lead: (count: number) =>
      `${count === 1 ? "One" : count === 2 ? "Two" : "Three"} of your fixes. Listen for the first version in your takes.`,
    said: "Said",
    clean: "Clean",
    all: (count: number) => `All ${count} ${count === 1 ? "fix" : "fixes"}`,
  },
  lead: (page: PracticePageId, total: number, clean: number) =>
    `${n(total, NOUNS[page])} from your ${FROM_SHEET[page] ? "speaking sheet" : "question banks"}. ${clean} ${clean === 1 ? "has" : "have"} a clean take.`,
  noun: (page: PracticePageId) => NOUNS[page],
  oneAtATime: "One at a time",
  shuffle: "Shuffle",
  hear: "Hear",
  hearLabel: (text: string) => `Hear ${text}`,
  clean: "Clean",
  cleanTake: "Clean take",
  cleanLabel: (text: string) => `Clean take: ${text}`,
  all: (page: PracticePageId) => `All ${NOUNS[page].many}`,
  position: (i: number, total: number) => `${i} of ${total}`,
  previous: "Previous",
  next: "Next",
  previousLabel: (page: PracticePageId) => `Previous ${NOUNS[page].one}`,
  nextLabel: (page: PracticePageId) => `Next ${NOUNS[page].one}`,
  hint: (page: PracticePageId) => `Arrow keys or swipe to move between ${NOUNS[page].many}.`,
  oneHeading: (label: string) => `${label}, one at a time`,
  said: "Said",
  target: (time: string) => `Target ${time}`,
  checkFailed: "That tick was not saved. Try again.",
  empty: {
    words: { title: "No words yet", body: "Words come from a speaking sheet on a job's Prep tab. Open a job, then ask your Claude to write one through the Jobsmith bridge, or paste one in markdown with a", code: "## Words", tail: "heading." },
    phrases: { title: "No phrases yet", body: "Phrases come from a speaking sheet on a job's Prep tab. Open a job, then ask your Claude to write one through the Jobsmith bridge, or paste one in markdown with a", code: "## Phrases", tail: "heading." },
    fixes: { title: "No fixes yet", body: "Fixes come from a speaking sheet on a job's Prep tab. Open a job, then ask your Claude to write one through the Jobsmith bridge, or paste one in markdown with a", code: "## Fixes", tail: "heading." },
    sentences: { title: "No sentences yet", body: "Sentences come from the Say lines in a job's question bank. Open a job and add a question bank on its Prep tab.", code: null, tail: null },
    long: { title: "No long answers yet", body: "Long answers come from a question bank answer with a", code: "**Long version:**", tail: "block. Open a job and add one on its Prep tab." },
  } satisfies Record<PracticePageId, { title: string; body: string; code: string | null; tail: string | null }>,
  emptyListen: { title: "No tracks yet", body: "Listen plays a job's question banks and pitches. Open a job and add one on its Prep tab." },
  openBoard: "Open Board",
  listen: {
    title: "Listen",
    lead: (count: number) => `${count} ${count === 1 ? "track" : "tracks"} from your question banks and pitches. Each opens in the player.`,
    questions: (count: number) => `${count} ${count === 1 ? "question" : "questions"}`,
    pitch: "Pitch",
    open: (title: string) => `Listen to ${title}`,
  },
  off: {
    title: "Say it out loud is off",
    lines: [
      "Speaking practice for interviews: your words, phrases, fixes and answers, said out loud, recorded and played back in this browser. Nothing you record leaves it.",
      "Once it is on, it opens from Library and from a job's Prep tab. You can turn it off again in Settings.",
    ],
    turnOn: "Turn on",
    openSettings: "Open Settings",
    failed: "Say it out loud was not turned on. Try again.",
  },
} as const;
