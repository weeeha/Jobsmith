"use client";

import * as React from "react";
import { Mic, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { browserMediaEnv, type MediaEnv, type RecorderLike, type StreamLike } from "@/components/player/record-answer";

export const RECORD_COPY = {
  region: "Record a take",
  idle: "No take yet",
  recording: "Recording",
  ready: "Take ready",
  playing: "Playing",
  blocked: "Microphone blocked",
  note: "Takes stay in this browser and are gone when you leave the page.",
  record: "Record",
  recordAgain: "Record again",
  stop: "Stop",
  play: "Play",
} as const;

/** The slice of an audio element the bar plays a take with. */
export interface TakePlayer {
  onended: (() => void) | null;
  play(): unknown;
  pause(): void;
}

type Phase = "idle" | "recording" | "ready" | "playing" | "blocked";

function browserPlayer(url: string): TakePlayer {
  const audio = new Audio(url);
  return audio as unknown as TakePlayer;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Record, Stop and Play for one take, fixed to the bottom of a practice page.
 * The take lives in memory only: nothing is uploaded, and it is dropped when
 * the item changes or the page is left.
 */
export function RecordBar({
  itemKey,
  env: envProp,
  createPlayer = browserPlayer,
}: {
  itemKey: string;
  env?: MediaEnv;
  createPlayer?: (url: string) => TakePlayer;
}) {
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [seconds, setSeconds] = React.useState(0);
  const [hasTake, setHasTake] = React.useState(false);
  const [supported, setSupported] = React.useState(true);
  const envRef = React.useRef<MediaEnv | null>(envProp ?? null);
  const recorderRef = React.useRef<RecorderLike | null>(null);
  const streamRef = React.useRef<StreamLike | null>(null);
  const urlRef = React.useRef<string | null>(null);
  const playerRef = React.useRef<TakePlayer | null>(null);
  // Bumped when the item changes or the bar goes, so a microphone grant that lands late is stopped.
  const generationRef = React.useRef(0);
  // True while the microphone prompt is open, so a second click cannot open a second stream.
  const startingRef = React.useRef(false);

  React.useEffect(() => {
    if (envRef.current === null) envRef.current = browserMediaEnv();
    const env = envRef.current;
    setSupported(env.getUserMedia !== null && env.createRecorder !== null);
  }, []);

  const dropTake = React.useCallback(() => {
    playerRef.current?.pause();
    playerRef.current = null;
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const stopStream = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // A new item starts with no take; a recording in progress is thrown away.
  const [shownKey, setShownKey] = React.useState(itemKey);
  if (shownKey !== itemKey) {
    setShownKey(itemKey);
    setPhase("idle");
    setSeconds(0);
    setHasTake(false);
  }
  React.useEffect(() => {
    return () => {
      generationRef.current += 1;
      const recorder = recorderRef.current;
      if (recorder !== null) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.stop();
        recorderRef.current = null;
      }
      stopStream();
      dropTake();
    };
  }, [itemKey, dropTake, stopStream]);

  React.useEffect(() => {
    const onHide = () => dropTake();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [dropTake]);

  // The timer counts only while the page is visible.
  React.useEffect(() => {
    if (phase !== "recording") return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      if (!document.hidden) setSeconds((s) => s + (now - last) / 1000);
      last = now;
    }, 250);
    return () => window.clearInterval(id);
  }, [phase]);

  async function record() {
    const env = envRef.current ?? browserMediaEnv();
    envRef.current = env;
    if (env.getUserMedia === null || env.createRecorder === null) return;
    if (startingRef.current || recorderRef.current !== null) return;
    startingRef.current = true;
    dropTake();
    setHasTake(false);
    const generation = generationRef.current;
    let stream: StreamLike;
    try {
      stream = await env.getUserMedia();
    } catch {
      if (generation === generationRef.current) setPhase("blocked");
      return;
    } finally {
      startingRef.current = false;
    }
    if (generation !== generationRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;
    const recorder = env.createRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      stopStream();
      recorderRef.current = null;
      if (chunks.length === 0) {
        setPhase("idle");
        return;
      }
      urlRef.current = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      setHasTake(true);
      setPhase("ready");
    };
    recorderRef.current = recorder;
    setSeconds(0);
    setPhase("recording");
    recorder.start();
  }

  function stop() {
    if (phase === "recording") {
      recorderRef.current?.stop();
      return;
    }
    if (phase === "playing") {
      playerRef.current?.pause();
      setPhase("ready");
    }
  }

  function play() {
    if (urlRef.current === null) return;
    const player = createPlayer(urlRef.current);
    player.onended = () => setPhase("ready");
    playerRef.current = player;
    setPhase("playing");
    void player.play();
  }

  if (!supported) return null;

  const busy = phase === "recording" || phase === "playing";
  const status = RECORD_COPY[phase];

  return (
    <div role="region" aria-label={RECORD_COPY.region} className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-2 px-4 pt-3 pb-safe sm:flex-nowrap sm:gap-4 sm:px-6 sm:pb-3">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
          <span className="min-w-12 text-xl font-semibold tabular-nums">{clock(seconds)}</span>
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {phase === "recording" ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" /> : null}
            <span role="status">{status}</span>
          </p>
        </div>
        <p className="hidden max-w-64 text-xs text-muted-foreground md:block">{RECORD_COPY.note}</p>
        <div className="flex flex-1 basis-full gap-2 sm:flex-none sm:basis-auto">
          <Button
            type="button"
            size="touch"
            variant={busy ? "outline" : "default"}
            className="flex-1 sm:min-w-36 sm:flex-none"
            disabled={busy}
            onClick={() => void record()}
          >
            <Mic aria-hidden />
            {hasTake ? RECORD_COPY.recordAgain : RECORD_COPY.record}
          </Button>
          <Button type="button" size="touch" variant={busy ? "default" : "outline"} className="flex-1 sm:min-w-26 sm:flex-none" disabled={!busy} onClick={stop}>
            <Square aria-hidden />
            {RECORD_COPY.stop}
          </Button>
          <Button type="button" size="touch" variant="outline" className="flex-1 sm:min-w-26 sm:flex-none" disabled={!hasTake || busy} onClick={play}>
            <Play aria-hidden />
            {RECORD_COPY.play}
          </Button>
        </div>
      </div>
    </div>
  );
}
