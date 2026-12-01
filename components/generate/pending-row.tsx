"use client";

import * as React from "react";
import { TASK_WORDS } from "@/lib/generate/describe";
import type { GenerationView } from "@/lib/generate/status";
import type { WriteTask } from "@/lib/generate/values";

/** One line for a run in progress, with the seconds it has taken. */
export function PendingRow({ view }: { view: GenerationView }) {
  const [seconds, setSeconds] = React.useState(0);
  React.useEffect(() => {
    const started = new Date(view.startedAt).getTime();
    const update = () => setSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [view.startedAt]);
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {`Writing your ${TASK_WORDS[view.task as WriteTask]}`}
      <span className="tabular-nums">{` · ${seconds} s`}</span>
    </p>
  );
}
