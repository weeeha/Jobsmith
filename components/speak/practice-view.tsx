"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, List, Shuffle, Smartphone, Square, SquareCheck, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { browserSpeakerEnv } from "@/components/player/speaker";
import { setSpeakCheckAction } from "@/app/(speak)/speak/actions";
import { SPEAK_COPY } from "@/lib/speak/copy";
import type { PracticeItem } from "@/lib/speak/load";
import { speakHref, type PracticePageId } from "@/lib/speak/pages";
import { formatTarget } from "@/lib/speak/sentences";
import { cn } from "cn";
import { RecordBar } from "./record-bar";
import { SPEAK_COLUMN } from "./speak-header";
import { Stress } from "./stress";

type Props = {
  page: PracticePageId;
  label: string;
  items: PracticeItem[];
  view: "list" | "one";
  index: number;
  from: string;
  voice: string | null;
  source: React.ReactNode;
};

function shuffled(length: number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const noSubscribe = () => () => {};

/** Hear reads a line with the browser's own voice; the button is off where the browser has none. */
function useHear(voice: string | null) {
  const available = React.useSyncExternalStore(
    noSubscribe,
    () => browserSpeakerEnv().speech !== null,
    () => true,
  );
  const hear = React.useCallback(
    (text: string) => {
      const speech = browserSpeakerEnv().speech;
      if (speech === null) return;
      speech.synth.cancel();
      const utterance = speech.createUtterance(text);
      if (voice !== null) {
        const found = speech.synth.getVoices().find((v) => v.voiceURI === voice || v.name === voice);
        if (found) utterance.voice = found;
      }
      speech.synth.speak(utterance);
    },
    [voice],
  );
  return { hear, available };
}

/** Words to say: the stressed respelling for a word, what was said for a fix. */
function ItemDetail({ page, item, size }: { page: PracticePageId; item: PracticeItem; size: "row" | "one" }) {
  if (page === "words" && item.detail !== null) {
    return <Stress respelling={item.detail} className={size === "one" ? "text-xl" : "text-sm"} />;
  }
  if (page === "fixes" && item.detail !== null) {
    return (
      <span className={cn("text-muted-foreground", size === "one" ? "text-base" : "text-sm")}>
        <span className="text-xs">{SPEAK_COPY.said} </span>
        {item.detail}
      </span>
    );
  }
  if (page === "long" && item.targetSeconds !== undefined) {
    return <span className="text-sm text-muted-foreground tabular-nums">{SPEAK_COPY.target(formatTarget(item.targetSeconds))}</span>;
  }
  return null;
}

export function PracticeView(props: Props) {
  const { page, items, from } = props;
  const [shuffledOrder, setOrder] = React.useState<number[]>(() => items.map((_, i) => i));
  const [checked, setChecked] = React.useState<Record<string, boolean>>(() => Object.fromEntries(items.map((i) => [i.key, i.checked])));
  const [rawPos, setPos] = React.useState(() => Math.min(Math.max(props.index, 1), Math.max(items.length, 1)) - 1);
  // A refresh can bring fewer or more lines than the shuffle was made for: fall back to document order.
  const order = shuffledOrder.length === items.length ? shuffledOrder : items.map((_, i) => i);
  const pos = Math.min(rawPos, Math.max(items.length - 1, 0));
  const [live, setLive] = React.useState("");
  const { hear, available } = useHear(props.voice);
  const one = props.view === "one";
  const listHref = speakHref(page, from);
  const clean = items.filter((i) => checked[i.key]).length;

  function toggle(item: PracticeItem) {
    const next = !checked[item.key];
    setChecked((c) => ({ ...c, [item.key]: next }));
    void setSpeakCheckAction(item.key, next)
      .then((out) => {
        if (!out.ok) throw new Error(out.message);
      })
      .catch(() => {
        setChecked((c) => ({ ...c, [item.key]: !next }));
        toast.error(SPEAK_COPY.checkFailed);
      });
  }

  const current = items[order[pos] ?? 0] ?? items[0];

  const go = React.useCallback(
    (to: number) => {
      if (items.length === 0) return;
      const nextPos = (to + items.length) % items.length;
      setPos(nextPos);
      const item = items[order[nextPos]];
      setLive(`${SPEAK_COPY.position(nextPos + 1, items.length)}: ${item.text}`);
      window.history.replaceState(null, "", speakHref(page, from, { view: "one", i: String(nextPos + 1) }));
    },
    [items, order, page, from],
  );

  React.useEffect(() => {
    if (!one) return;
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (event.key === "ArrowLeft") go(pos - 1);
      if (event.key === "ArrowRight") go(pos + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [one, go, pos]);

  const touch = React.useRef<{ x: number; y: number } | null>(null);
  function onTouchStart(event: React.TouchEvent) {
    const t = event.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(event: React.TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (start === null) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - start.x;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(t.clientY - start.y)) go(dx < 0 ? pos + 1 : pos - 1);
  }

  function shuffle() {
    setOrder(shuffled(items.length));
    if (one) {
      setPos(0);
      window.history.replaceState(null, "", speakHref(page, from, { view: "one", i: "1" }));
    }
  }

  if (items.length === 0) {
    const e = SPEAK_COPY.empty[page];
    return (
      <main className={cn(SPEAK_COLUMN, "flex flex-col gap-6 pt-4 pb-12 md:pt-6")}>
        <h1 className="text-xl font-semibold">{props.label}</h1>
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <h2 className="text-base font-semibold">{e.title}</h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            {e.body}
            {e.code !== null ? (
              <>
                {" "}
                <code className="font-mono text-foreground">{e.code}</code> {e.tail}
              </>
            ) : null}
          </p>
          <Link href="/board" className={buttonVariants({ variant: "outline", size: "lg" })}>
            {SPEAK_COPY.openBoard}
          </Link>
        </div>
      </main>
    );
  }

  const bar = <RecordBar itemKey={one ? current.key : `list:${page}`} />;

  if (one) {
    const big =
      page === "words" ? "text-4xl md:text-5xl font-semibold" : page === "long" ? "text-base text-left" : "text-2xl md:text-3xl font-semibold";
    return (
      <>
        <main className={cn(SPEAK_COLUMN, "flex flex-col gap-5 pt-4 pb-44 wrap-anywhere md:gap-6 md:pt-6 md:pb-28")}>
          <h1 className="sr-only">{SPEAK_COPY.oneHeading(props.label)}</h1>
          <div className="flex items-center gap-2">
            <Link href={listHref} className={buttonVariants({ variant: "ghost", size: "lg" })}>
              <List aria-hidden />
              {SPEAK_COPY.all(page)}
            </Link>
            <span className="flex-1 text-center text-sm text-muted-foreground tabular-nums">{SPEAK_COPY.position(pos + 1, items.length)}</span>
            <Button type="button" variant="ghost" size="lg" onClick={shuffle}>
              <Shuffle aria-hidden />
              {SPEAK_COPY.shuffle}
            </Button>
          </div>
          <div className="flex items-center gap-4 md:min-h-88" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <Button type="button" variant="outline" className="hidden size-11 rounded-full md:inline-flex" aria-label={SPEAK_COPY.previousLabel(page)} onClick={() => go(pos - 1)}>
              <ChevronLeft aria-hidden className="size-5" />
            </Button>
            <div className={cn("flex min-w-0 flex-1 flex-col gap-3 py-6", page === "long" ? "items-start" : "items-center text-center")}>
              {current.group !== null && page !== "long" ? <p className="text-sm text-muted-foreground">{current.group}</p> : null}
              {page === "long" && current.detail !== null ? <h2 className="text-xl font-semibold">{current.detail}</h2> : null}
              {page === "long" ? <ItemDetail page={page} item={current} size="one" /> : null}
              <p className={cn("max-w-3xl wrap-anywhere", big)}>{current.text}</p>
              {page !== "long" ? <ItemDetail page={page} item={current} size="one" /> : null}
              {current.note !== null ? <p className="max-w-md text-base text-muted-foreground">{current.note}</p> : null}
              <div className="flex w-full flex-wrap justify-center gap-2 pt-2 md:w-auto">
                <Button type="button" variant="outline" size="touch" className="flex-1 md:min-w-34 md:flex-none" disabled={!available} aria-label={SPEAK_COPY.hearLabel(current.text)} onClick={() => hear(current.text)}>
                  <Volume2 aria-hidden />
                  {SPEAK_COPY.hear}
                </Button>
                <Button type="button" variant="outline" size="touch" className="flex-1 md:min-w-34 md:flex-none" aria-pressed={checked[current.key] === true} onClick={() => toggle(current)}>
                  {checked[current.key] ? <SquareCheck aria-hidden className="text-primary" /> : <Square aria-hidden />}
                  {SPEAK_COPY.cleanTake}
                </Button>
              </div>
            </div>
            <Button type="button" variant="outline" className="hidden size-11 rounded-full md:inline-flex" aria-label={SPEAK_COPY.nextLabel(page)} onClick={() => go(pos + 1)}>
              <ChevronRight aria-hidden className="size-5" />
            </Button>
          </div>
          <div className="flex gap-2 md:hidden">
            <Button type="button" variant="outline" size="touch" className="flex-1" onClick={() => go(pos - 1)}>
              <ChevronLeft aria-hidden />
              {SPEAK_COPY.previous}
            </Button>
            <Button type="button" variant="outline" size="touch" className="flex-1" onClick={() => go(pos + 1)}>
              {SPEAK_COPY.next}
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">{SPEAK_COPY.hint(page)}</p>
          <p className="sr-only" aria-live="polite">
            {live}
          </p>
        </main>
        {bar}
      </>
    );
  }

  // The list, grouped where the page has groups.
  const rows = order.map((i) => ({ item: items[i], at: i }));
  const groups: { name: string | null; rows: typeof rows }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.name === row.item.group) last.rows.push(row);
    else groups.push({ name: row.item.group, rows: [row] });
  }

  return (
    <>
      <main className={cn(SPEAK_COLUMN, "flex flex-col gap-5 pt-4 pb-44 wrap-anywhere md:gap-6 md:pt-6 md:pb-28")}>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 basis-96 flex-col gap-1">
            <h1 className="text-xl font-semibold">{props.label}</h1>
            <p className="max-w-2xl text-sm text-muted-foreground">{SPEAK_COPY.lead(page, items.length, clean)}</p>
          </div>
          <div className="flex w-full gap-2 md:w-auto">
            <Link href={speakHref(page, from, { view: "one", i: "1" })} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "flex-1 md:flex-none")}>
              <Smartphone aria-hidden />
              {SPEAK_COPY.oneAtATime}
            </Link>
            <Button type="button" variant="outline" size="lg" className="flex-1 md:flex-none" onClick={shuffle}>
              <Shuffle aria-hidden />
              {SPEAK_COPY.shuffle}
            </Button>
          </div>
        </div>
        {groups.map((group, g) => (
          <section key={`${group.name ?? ""}-${g}`} aria-label={group.name ?? props.label} className="flex flex-col gap-2">
            {group.name !== null ? <h2 className="text-sm font-medium text-muted-foreground">{group.name}</h2> : null}
            <ul className="rounded-2xl bg-card shadow-lift dark:shadow-none">
              {group.rows.map(({ item, at }) => (
                <li key={item.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-3 pr-2 pl-4 first:border-t-0 md:flex-nowrap md:pr-3">
                  <div className={cn("flex min-w-0 flex-col", page === "words" ? "flex-1 md:w-52 md:flex-none" : "flex-1")}>
                    <Link
                      href={speakHref(page, from, { view: "one", i: String(at + 1) })}
                      className={cn(
                        "break-words underline decoration-transparent underline-offset-4 transition-colors duration-fast ease-standard hover:decoration-current",
                        page === "words" ? "text-base font-semibold" : "text-sm font-medium",
                      )}
                    >
                      {page === "long" && item.detail !== null ? item.detail : item.text}
                    </Link>
                    <ItemDetail page={page} item={item} size="row" />
                  </div>
                  {page === "words" ? (
                    <p className={cn("order-last basis-full text-sm text-muted-foreground md:order-none md:basis-auto md:flex-1", item.note === null && "hidden md:block")}>
                      {item.note}
                    </p>
                  ) : null}
                  <Button type="button" variant="ghost" size="icon" className="size-10 md:size-8" disabled={!available} aria-label={SPEAK_COPY.hearLabel(item.text)} onClick={() => hear(item.text)}>
                    <Volume2 aria-hidden />
                  </Button>
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground has-checked:text-foreground md:min-h-8">
                    <input type="checkbox" className="size-4 accent-primary" checked={checked[item.key] === true} onChange={() => toggle(item)} aria-label={SPEAK_COPY.cleanLabel(item.text)} />
                    {SPEAK_COPY.clean}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {props.source}
      </main>
      {bar}
    </>
  );
}
