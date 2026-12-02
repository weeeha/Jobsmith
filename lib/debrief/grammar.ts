import { parseQuestionLine } from "@/lib/prep/parse";
import { ASKED_TEXT_MAX, QUOTE_MAX_CHARS, type AskOutcome, type NextKind, type SuggestionWarning } from "./values";

export type ParsedAsk = {
  text: string;
  outcome: AskOutcome;
  why: string | null;
  quote: string | null;
  said: string | null;
  spine: string | null;
  warnings: SuggestionWarning[];
};
export type ParsedLanded = { title: string; text: string };
export type ParsedFollowUp = { text: string; dueOn: string | null; warnings: SuggestionWarning[] };
export type GrammarProblem = {
  code: "unknown_went" | "bad_date" | "empty_heading" | "bad_rating";
  detail: string;
};
export type ParsedDebrief = {
  hasGrammar: boolean;
  rating: number | null;
  asked: ParsedAsk[];
  landed: ParsedLanded[];
  didNotLand: string[];
  followUps: ParsedFollowUp[];
  next: { kind: NextKind; text: string } | null;
  notes: string;
  transcript: string | null;
  problems: GrammarProblem[];
};

type Section = "asked" | "landed" | "didNotLand" | "followUps" | "next" | "rating" | "transcript";

const HEADINGS: Record<string, Section> = {
  asked: "asked",
  "questions asked": "asked",
  landed: "landed",
  "what worked": "landed",
  "did not land": "didNotLand",
  "what did not work": "didNotLand",
  "follow-ups": "followUps",
  "next steps": "next",
  rating: "rating",
  transcript: "transcript",
};

const OUTCOMES: Record<string, AskOutcome> = {
  held: "held",
  landed: "held",
  good: "held",
  wobbled: "wobbled",
  shaky: "wobbled",
  okay: "wobbled",
  missed: "missed",
  blanked: "missed",
  bad: "missed",
};

const NEXT_KINDS: [RegExp, NextKind][] = [
  [/^next[ _]round(?![\p{L}\p{N}])/iu, "next_round"],
  [/^waiting(?![\p{L}\p{N}])/iu, "waiting"],
  [/^rejected(?![\p{L}\p{N}])/iu, "rejected"],
  [/^withdrawn(?![\p{L}\p{N}])/iu, "withdrawn"],
];

const H2 = /^##(?!#)\s*(.*)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const ASK_LABEL = /^\s*(?:[-*+]\s+)?\*\*(Went|Why|Said|Spine):?\*\*:?\s*(.*)$/i;
const RATING_LABEL = /^\s*\*\*Rating:?\*\*:?\s*(.*)$/i;
const NEXT_LABEL = /^\s*\*\*Next:?\*\*:?\s*(.*)$/i;
const TITLE_LABEL = /^\*\*(.+?):?\*\*:?\s*(.*)$/;
const QUOTED = /"([^"]+)"|“([^”]+)”/;
const DOTTED_DATE = /^\d{4}-\d{1,2}-\d{1,2}$/;
const FRONT_MATTER_LINE = /^[A-Za-z_][\w-]*\s*:(\s.*)?$/;

// Finds a trailing "(due X)" or "\u00B7 YYYY-MM-DD" by index, not by regex,
// so a long run of spaces cannot make the scan quadratic. `item` is trimmed.
function splitDue(item: string): { text: string; value: string } | null {
  if (item.endsWith(")")) {
    const open = item.toLowerCase().lastIndexOf("(due");
    if (open !== -1 && /^\(due\s/i.test(item.slice(open, open + 6))) {
      return { text: item.slice(0, open).trim(), value: item.slice(open + 4, -1).trim() };
    }
  }
  const dot = item.lastIndexOf("\u00B7");
  if (dot !== -1) {
    const tail = item.slice(dot + 1).trim();
    if (DOTTED_DATE.test(tail)) return { text: item.slice(0, dot).trim(), value: tail };
  }
  return null;
}

function headingSection(line: string): { name: string; section: Section | null } | null {
  const m = H2.exec(line);
  if (!m) return null;
  const name = m[1].trim().replace(/:$/, "").trim();
  return { name, section: HEADINGS[name.toLowerCase()] ?? null };
}

// True when the text holds any grammar heading or a Transcript heading.
export function hasDebriefHeading(text: string): boolean {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .some((line) => headingSection(line.trimEnd())?.section != null);
}

function validDate(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(y, mo - 1, d));
  const ok = at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d;
  return ok ? value : null;
}

function quotedSpan(text: string): string | null {
  const m = QUOTED.exec(text);
  const span = m ? (m[1] ?? m[2]).trim() : "";
  return span === "" ? null : span;
}

type OpenAsk = {
  text: string;
  went: string | null;
  why: string | null;
  said: string | null;
  spine: string | null;
  last: "went" | "why" | "said" | "spine" | null;
};

// A tolerant, pure reader for a debrief document. It never throws and never
// rejects: whatever it does not read lands in `notes` or in `problems`.
export function parseDebrief(bodyMd: string): ParsedDebrief {
  const lines = String(bodyMd ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: ParsedDebrief = {
    hasGrammar: false,
    rating: null,
    asked: [],
    landed: [],
    didNotLand: [],
    followUps: [],
    next: null,
    notes: "",
    transcript: null,
    problems: [],
  };
  const notes: string[] = [];
  const transcript: string[] = [];
  const problems = out.problems;

  let start = 0;
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    // Only a span of `key: value` lines is front matter; prose between two
    // rules is the author's text and stays in the notes.
    const span = close > 0 ? lines.slice(1, close).filter((l) => l.trim() !== "") : [];
    if (close > 0 && span.every((l) => FRONT_MATTER_LINE.test(l.trim()))) start = close + 1;
  }

  let section: Section | "other" | null = null;
  let headingName = "";
  let itemsInHeading = 0;
  let ratingSeen = false;
  let ask: OpenAsk | null = null;
  let nextLines: string[] | null = null;
  let lastList: "landed" | "didNotLand" | "followUps" | null = null;

  const finishAsk = () => {
    if (!ask) return;
    const warnings: SuggestionWarning[] = [];
    let outcome: AskOutcome = "unclear";
    if (ask.went !== null && ask.went.trim() !== "") {
      const word = ask.went.trim().replace(/[.,;:!]+$/, "").toLowerCase();
      const hit = OUTCOMES[word];
      if (hit) outcome = hit;
      else {
        warnings.push("unknown_value");
        problems.push({ code: "unknown_went", detail: ask.went.trim() });
      }
    }
    const why = ask.why && ask.why.trim() !== "" ? ask.why.trim() : null;
    const rawQuote = why ? quotedSpan(why) : null;
    out.asked.push({
      text: ask.text,
      outcome,
      why,
      quote: rawQuote ? rawQuote.slice(0, QUOTE_MAX_CHARS) : null,
      said: ask.said && ask.said.trim() !== "" ? ask.said.trim() : null,
      spine: ask.spine && ask.spine.trim() !== "" ? ask.spine.trim() : null,
      warnings,
    });
    ask = null;
  };

  const finishNext = () => {
    if (!nextLines) return;
    const [first, ...rest] = nextLines;
    nextLines = null;
    const kind = NEXT_KINDS.find(([re]) => re.test(first.trim()));
    if (!kind) {
      notes.push(`Next: ${[first, ...rest].join("\n").trim()}`);
      return;
    }
    const remainder = first.trim().replace(kind[0], "").replace(/^[\s:.,;\-–·]+/, "");
    const text = [remainder, ...rest].join("\n").trim();
    out.next = { kind: kind[1], text };
    itemsInHeading += 1;
  };

  const closeHeading = () => {
    finishAsk();
    finishNext();
    if (section && section !== "other" && section !== "transcript" && itemsInHeading === 0) {
      problems.push({ code: "empty_heading", detail: headingName });
    }
    lastList = null;
  };

  const readRating = (value: string) => {
    ratingSeen = true;
    const m = /^(\d+)(?:\s*\/\s*(\d+))?\s*$/.exec(value.trim());
    const n = m ? Number(m[1]) : NaN;
    const denominatorOk = m ? m[2] === undefined || Number(m[2]) === 5 : false;
    if (m && n >= 1 && n <= 5 && denominatorOk) {
      if (out.rating === null) out.rating = n;
    } else {
      problems.push({ code: "bad_rating", detail: value.trim() });
    }
    itemsInHeading += 1;
  };

  const addListItem = (kind: "landed" | "didNotLand" | "followUps", raw: string) => {
    const item = raw.trim();
    if (item === "") return;
    itemsInHeading += 1;
    lastList = kind;
    if (kind === "didNotLand") {
      out.didNotLand.push(item);
    } else if (kind === "landed") {
      const t = TITLE_LABEL.exec(item);
      out.landed.push(t ? { title: t[1].trim(), text: t[2].trim() } : { title: "", text: item });
    } else {
      let text = item;
      let dueOn: string | null = null;
      const hit = splitDue(text);
      if (hit) {
        text = hit.text;
        dueOn = validDate(hit.value);
        if (dueOn === null) problems.push({ code: "bad_date", detail: hit.value });
      }
      out.followUps.push({ text, dueOn, warnings: [] });
    }
  };

  const continueList = (line: string) => {
    const extra = line.trim();
    if (lastList === "didNotLand") out.didNotLand[out.didNotLand.length - 1] += ` ${extra}`;
    else if (lastList === "landed") out.landed[out.landed.length - 1].text += ` ${extra}`;
    else if (lastList === "followUps") out.followUps[out.followUps.length - 1].text += ` ${extra}`;
  };

  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i].trimEnd();

    if (section === "transcript") {
      transcript.push(line);
      continue;
    }

    const head = headingSection(line);
    if (head) {
      closeHeading();
      headingName = head.name;
      itemsInHeading = 0;
      if (head.section === null) {
        section = "other";
        notes.push(line);
      } else {
        section = head.section;
        if (section === "transcript") out.transcript = "";
      }
      continue;
    }
    if (/^#(?!#)\s/.test(line)) continue;
    if (line.trim() === "") {
      if (nextLines && nextLines.length > 0) nextLines.push("");
      continue;
    }

    const ratingLabel = RATING_LABEL.exec(line);
    if (ratingLabel) {
      finishNext();
      readRating(ratingLabel[1]);
      continue;
    }
    const nextLabel = NEXT_LABEL.exec(line);
    if (nextLines && (LIST_ITEM.test(line) || ASK_LABEL.test(line) || NEXT_LABEL.test(line) || parseQuestionLine(line))) {
      finishNext();
    }
    if (nextLabel && out.next === null && nextLines === null) {
      finishAsk();
      nextLines = [nextLabel[1]];
      continue;
    }
    if (nextLines) {
      nextLines.push(line.trim());
      continue;
    }

    if (section === "rating") {
      if (ratingSeen) notes.push(line);
      else readRating(line);
      continue;
    }
    if (section === "next") {
      if (out.next === null) nextLines = [line.trim()];
      else notes.push(line);
      continue;
    }

    if (section === "asked") {
      const label = ASK_LABEL.exec(line);
      if (label && ask) {
        const key = label[1].toLowerCase() as "went" | "why" | "said" | "spine";
        ask[key] = label[2];
        ask.last = key;
        continue;
      }
      const heading = parseQuestionLine(line);
      const listItem = heading ? null : LIST_ITEM.exec(line);
      const text = heading ? heading.text : listItem ? quotedSpan(listItem[1]) : null;
      if (text) {
        finishAsk();
        itemsInHeading += 1;
        ask = { text: text.slice(0, ASKED_TEXT_MAX), went: null, why: null, said: null, spine: null, last: null };
        continue;
      }
      if (ask && ask.last && /^\s/.test(line) && !listItem) {
        ask[ask.last] = `${ask[ask.last] ?? ""} ${line.trim()}`;
        continue;
      }
      notes.push(line);
      continue;
    }

    if (section === "landed" || section === "didNotLand" || section === "followUps") {
      const listItem = LIST_ITEM.exec(line);
      if (listItem) addListItem(section, listItem[1]);
      else if (lastList && /^\s/.test(line)) continueList(line);
      else addListItem(section, line);
      continue;
    }

    notes.push(line);
  }
  closeHeading();

  out.transcript = out.transcript === null ? null : transcript.join("\n").trim();
  out.notes = notes.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  out.hasGrammar =
    out.rating !== null ||
    out.asked.length > 0 ||
    out.landed.length > 0 ||
    out.didNotLand.length > 0 ||
    out.followUps.length > 0 ||
    out.next !== null;
  return out;
}
