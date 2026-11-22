import { GeneratePanel, type PanelEntry } from "@/components/generate/generate-panel";
import { loadWriteFacts } from "@/lib/generate/facts";
import { generateDeps } from "@/lib/generate/deps";
import { loadGenerations } from "@/lib/generate/status";
import type { Scoped } from "@/lib/db/scoped";

/** Server side of a tab's Write controls: reads the facts and the recent runs once. */
export async function GenerateSection(props: {
  s: Scoped;
  opportunityId: string;
  entries: PanelEntry[];
}): Promise<React.ReactElement | null> {
  const deps = generateDeps();
  const [facts, views] = await Promise.all([
    loadWriteFacts(props.s, props.opportunityId, props.entries.map((e) => e.documentKey)),
    loadGenerations(props.s, props.opportunityId, deps, new Date()),
  ]);
  return <GeneratePanel opportunityId={props.opportunityId} entries={props.entries} facts={facts} initialViews={views} />;
}
