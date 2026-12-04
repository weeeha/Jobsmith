"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { listGenerationsAction } from "@/app/(app)/jobs/[slug]/generate-actions";
import { useAnnounce } from "@/components/live-announcer";
import { forgetRun, wasRunStarted } from "@/components/generate/started-runs";
import { TASK_WORDS } from "@/lib/generate/describe";
import type { GenerationView } from "@/lib/generate/status";
import { GENERATION_POLL_MAX, GENERATION_POLL_MS, type WriteTask } from "@/lib/generate/values";

/**
 * Keeps a job's runs fresh while any is `running`: asks every three seconds, at
 * most 110 times (the longest run is four minutes), and stops when nothing is
 * running. A run that turns done is announced once and refreshes the page so the
 * new document appears. A run started from this tab counts as running until it is
 * seen finished, even when the panel first meets it already done.
 */
export function useGenerationPolling(
  opportunityId: string,
  active: boolean,
  initial: GenerationView[] = [],
  list: (id: string) => Promise<GenerationView[]> = listGenerationsAction,
): GenerationView[] {
  const [views, setViews] = React.useState<GenerationView[]>(initial);
  const announce = useAnnounce();
  const router = useRouter();
  const seen = React.useRef<Map<string, string>>(new Map());

  /** Notes each run's status and announces the ones that just finished; true if any did. */
  const record = React.useCallback(
    (next: GenerationView[]) => {
      let finished = false;
      for (const view of next) {
        const before = seen.current.get(view.id) ?? (wasRunStarted(view.id) ? "running" : undefined);
        if (before === "running" && view.status === "done") {
          announce(`Your ${TASK_WORDS[view.task as WriteTask] ?? "document"} is ready`);
          finished = true;
        }
        seen.current.set(view.id, view.status);
        if (view.status !== "running") forgetRun(view.id);
      }
      return finished;
    },
    [announce],
  );

  const apply = React.useCallback(
    (next: GenerationView[]) => {
      const finished = record(next);
      setViews(next);
      if (finished) router.refresh();
    },
    [record, router],
  );

  // The runs the page rendered with: a run started here that already finished is announced and
  // refreshed now, since no poll will see it change.
  React.useEffect(() => {
    if (record(initial)) router.refresh();
    // Only the first render's runs; later lists come from polls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = views.some((v) => v.status === "running");
  React.useEffect(() => {
    if (!active && !running) return;
    let count = 0;
    let cancelled = false;
    const tick = async () => {
      count += 1;
      const next = await list(opportunityId);
      if (cancelled) return;
      apply(next);
      if (count >= GENERATION_POLL_MAX || !next.some((v) => v.status === "running")) clearInterval(timer);
    };
    const timer = setInterval(() => void tick(), GENERATION_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, running, opportunityId, list, apply]);

  // A run started from a dialog is shown at once, before the first poll.
  React.useEffect(() => {
    if (active) void list(opportunityId).then(apply);
  }, [active, opportunityId, list, apply]);

  return views;
}
