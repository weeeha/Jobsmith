"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FailedRow, GenerationWarnings } from "@/components/generate/failed-row";
import { PendingRow } from "@/components/generate/pending-row";
import { useGenerationPolling } from "@/components/generate/use-generation-polling";
import { WriteDialog } from "@/components/generate/write-dialog";
import type { CreditsView } from "@/components/credits/write-paywall";
import type { WriteFacts } from "@/lib/generate/facts";
import type { GenerationView } from "@/lib/generate/status";
import type { WriteTask } from "@/lib/generate/values";

export type PanelEntry = {
  task: WriteTask;
  documentKey: string;
  stageId?: string;
  stageLabel?: string;
};

const sameEntry = (view: GenerationView, entry: PanelEntry) =>
  view.task === entry.task && (entry.stageId === undefined || view.stageId === entry.stageId);

/**
 * The Write buttons for a tab, the rows for runs in progress or failed, and the
 * warnings of the newest finished run, for the tasks given. One poll serves all.
 */
export function GeneratePanel({
  opportunityId,
  entries,
  facts,
  initialViews,
  credits,
}: {
  opportunityId: string;
  entries: PanelEntry[];
  facts: WriteFacts;
  initialViews: GenerationView[];
  credits?: CreditsView | null;
}) {
  const router = useRouter();
  const [started, setStarted] = React.useState(0);
  const views = useGenerationPolling(opportunityId, started > 0, initialViews);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {entries.map((entry) => (
          <WriteDialog
            key={`${entry.task}:${entry.stageId ?? ""}`}
            task={entry.task}
            opportunityId={opportunityId}
            stageId={entry.stageId}
            stageLabel={entry.stageLabel}
            documentKey={entry.documentKey}
            facts={facts}
            credits={credits}
            onStarted={() => setStarted((n) => n + 1)}
          />
        ))}
      </div>
      {entries.map((entry) => {
        const mine = views.filter((v) => sameEntry(v, entry));
        const running = mine.filter((v) => v.status === "running");
        const latest = mine[0];
        const newestDone = mine.find((v) => v.status === "done");
        return (
          <div key={`rows:${entry.task}:${entry.stageId ?? ""}`} className="flex flex-col gap-2">
            {running.map((view) => (
              <PendingRow key={view.id} view={view} />
            ))}
            {running.length === 0 && latest?.status === "failed" ? (
              <FailedRow view={latest} onRetried={() => { setStarted((n) => n + 1); router.refresh(); }} />
            ) : null}
            {newestDone ? <GenerationWarnings warnings={newestDone.warnings} /> : null}
          </div>
        );
      })}
    </div>
  );
}
