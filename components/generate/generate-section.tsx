import { GeneratePanel, type PanelEntry } from "@/components/generate/generate-panel";
import { loadWriteFacts } from "@/lib/generate/facts";
import { generateDeps } from "@/lib/generate/deps";
import { loadGenerations } from "@/lib/generate/status";
import type { Scoped } from "@/lib/db/scoped";
import { creditsView } from "@/lib/credits/view";

/** Server side of a tab's Write controls: reads the facts and the recent runs once. */
export async function GenerateSection(props: {
  s: Scoped;
  opportunityId: string;
  entries: PanelEntry[];
}): Promise<React.ReactElement | null> {
  const deps = generateDeps();
  const [facts, views, credits] = await Promise.all([
    loadWriteFacts(props.s, props.opportunityId, props.entries.map((e) => e.documentKey)),
    loadGenerations(props.s, props.opportunityId, deps, new Date()),
    creditsView(props.s, new Date()),
  ]);
  // Keyed by the runs and their states: a run started from outside the panel (the
  // refresh dialog) arrives with the next server render, and remounting hands
  // the panel that run so it starts polling.
  const runsKey = views.map((v) => `${v.id}:${v.status}`).join(",");
  return <GeneratePanel key={runsKey} opportunityId={props.opportunityId} entries={props.entries} facts={facts} initialViews={views} credits={credits} />;
}
