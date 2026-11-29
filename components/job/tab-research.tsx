import { getDocument } from "@/lib/artifacts/read";
import { formatDocRef, researchGroups, scopeOf, selectDoc, type DocRef } from "@/lib/artifacts/tabs";
import { DEFAULT_KIND_FOR_TAB } from "@/lib/artifacts/kinds";
import { DocumentList } from "@/components/job/document-list";
import { CompareVersionsLink } from "@/components/compare/compare-links";
import { WhatsNewPanel } from "@/components/research/whats-new-panel";
import { loadWhatsNew, panelOpen } from "@/lib/research/panel";
import { formatCompareHref } from "@/lib/compare/pair";
import { RefreshDialogTrigger } from "@/components/research/refresh-dialog";
import { refreshRequestOf } from "@/lib/research/refresh";
import { DocumentView } from "@/components/job/document-view";
import { PasteDialogTrigger } from "@/components/job/paste-dialog";
import { EmptyState } from "@/components/super-ai/empty-state";
import { MarkResearchedButton } from "@/components/job/mark-researched-button";
import { GenerateSection } from "@/components/generate/generate-section";
import { ARTIFACT_KEYS } from "@/lib/generate/values";
import { generateDeps } from "@/lib/generate/deps";
import { creditsView } from "@/lib/credits/view";
import { TASK_COSTS } from "@/lib/credits/costs";
import { REFRESH_TASKS } from "@/lib/research/refresh";
import type { Scoped, ArtifactMeta } from "@/lib/db/scoped";

export async function TabResearch(props: {
  s: Scoped;
  slug: string;
  opportunityId: string;
  companyId: string;
  companyName: string;
  jobDocuments: ArtifactMeta[];
  docRef: DocRef | null;
  basePath: string;
  stages: { id: string; label: string }[];
}): Promise<React.ReactElement> {
  const companyDocuments = await props.s.artifact.listLatestForCompany(props.companyId);
  const now = new Date();
  const groups = researchGroups(props.jobDocuments, companyDocuments, props.companyName);
  const selected = selectDoc(groups, props.docRef);

  const pasteTrigger = (
    <PasteDialogTrigger
      opportunityId={props.opportunityId}
      target={{ mode: "new" }}
      defaultKind={DEFAULT_KIND_FOR_TAB.research}
      stages={props.stages}
      label="Paste markdown"
    />
  );

  const writer = (
    <GenerateSection
      s={props.s}
      opportunityId={props.opportunityId}
      entries={[{ task: "fit_brief", documentKey: ARTIFACT_KEYS.fit_brief }]}
    />
  );

  const acknowledged = (await props.s.event.opportunityIdsWithKind("research_acknowledged")).has(props.opportunityId);

  if (selected === null) {
    return (
      <section aria-label="Research" className="flex flex-col gap-4 py-4">
        <div className="flex flex-wrap items-center gap-2">{pasteTrigger}</div>
        {writer}
        <EmptyState
          size="panel"
          title="No research yet."
          description={
            acknowledged
              ? "You marked this job as researched. Push research from the command line or paste markdown to add it here."
              : "Push research from the command line or paste markdown, or say you did it yourself."
          }
          action={acknowledged ? undefined : <MarkResearchedButton opportunityId={props.opportunityId} />}
        />
      </section>
    );
  }

  const scope = scopeOf(selected);
  const selectedRef: DocRef = { scope, key: selected.key };
  const doc = (await getDocument(
    props.s,
    { opportunityId: props.opportunityId, companyId: props.companyId },
    selectedRef,
  ))!;
  const scopeRef = scope === "company" ? { companyId: props.companyId } : { opportunityId: props.opportunityId };
  const whatsNew = await loadWhatsNew(props.s, scopeRef, props.companyId, selected.key, doc.current.version);
  const openRequest = refreshRequestOf(doc.current);
  const refreshAt = openRequest?.at ?? null;
  const aiOn = generateDeps().ai !== null;
  const credits = aiOn ? await creditsView(props.s, now) : null;
  const stageLabel = props.stages.find((st) => st.id === doc.current.stageId)?.label ?? null;

  return (
    <section aria-label="Research" className="flex flex-col gap-4 py-4">
      <div className="flex flex-wrap items-center gap-2">{pasteTrigger}</div>
      {writer}
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <div className="md:w-64 md:shrink-0">
          <DocumentList
            label="Research documents"
            groups={groups}
            selected={selectedRef}
            basePath={props.basePath}
            tab="research"
            now={now}
          />
        </div>
        {/* min-w-0: without it this flex sibling floors at its content's
            width, and a wide table or an unbroken long string inside the
            document view would push this column - and the whole page -
            wider than the viewport. */}
        <div className="min-w-0 md:flex-1">
          <DocumentView
            doc={doc.current}
            companyName={scope === "company" ? props.companyName : null}
            stageLabel={stageLabel}
            now={now}
            panel={
              whatsNew ? (
                <WhatsNewPanel
                  version={doc.current.version}
                  lines={whatsNew.lines}
                  open={panelOpen(doc.current.createdAt, now)}
                  compareHref={formatCompareHref(`${props.basePath}/compare`, {
                    doc: selectedRef,
                    a: whatsNew.baseVersion,
                    b: doc.current.version,
                  })}
                />
              ) : null
            }
            actions={
              // Keyed by the document, same reasoning as the editor's own
              // key on the Documents tab: a history navigation that lands
              // back on this tree at the same position must not hand this
              // dialog's open state, or its uncontrolled fields, to a
              // different document.
              <>
              <PasteDialogTrigger
                key={formatDocRef(selectedRef)}
                opportunityId={props.opportunityId}
                target={{ mode: "version", scope, key: selected.key }}
                defaultKind={doc.current.kind}
                stages={props.stages}
                initial={{ title: doc.current.title, kind: doc.current.kind, stageId: doc.current.stageId }}
                label="Paste a new version"
                ariaLabel={`Paste a new version of ${doc.current.title}`}
                variant="outline"
              />
              <RefreshDialogTrigger
                key={`refresh:${formatDocRef(selectedRef)}:${refreshAt?.getTime() ?? "none"}`}
                target={{ slug: props.slug, scope }}
                opportunityId={props.opportunityId}
                docKey={selected.key}
                title={doc.current.title}
                kind={doc.current.kind}
                stageId={doc.current.stageId}
                version={doc.current.version}
                latest
                stageOptions={props.stages}
                open={openRequest}
                aiFitBrief={aiOn}
                fitBriefCost={credits ? { credits: TASK_COSTS[REFRESH_TASKS.fit_brief], balance: credits.remaining } : null}
              />
              <CompareVersionsLink
                  key={`compare:${formatDocRef(selectedRef)}`}
                  basePath={`${props.basePath}/compare`}
                  docRef={selectedRef}
                  versions={doc.versions.length}
                  title={doc.current.title}
                />
              </>
            }
          />
        </div>
      </div>
    </section>
  );
}
