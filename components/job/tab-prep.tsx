import { getDocument } from "@/lib/artifacts/read";
import { formatDocRef, prepGroups, selectDoc, type DocRef } from "@/lib/artifacts/tabs";
import { DocumentList } from "@/components/job/document-list";
import { CompareVersionsLink } from "@/components/compare/compare-links";
import { DocumentView } from "@/components/job/document-view";
import { PasteDialogTrigger } from "@/components/job/paste-dialog";
import { BridgePanel } from "@/components/job/bridge-panel";
import { PrepHub } from "@/components/prep/prep-hub";
import { DebriefsBlock } from "@/components/debrief/debriefs-block";
import { listDebriefRows } from "@/lib/debrief/list";
import { GenerateSection } from "@/components/generate/generate-section";
import { QUESTION_COUNTS } from "@/lib/generate/tasks/question-bank";
import { questionBankKey } from "@/lib/generate/values";
import type { Scoped, ArtifactMeta, StageRow } from "@/lib/db/scoped";

export async function TabPrep(props: {
  s: Scoped;
  opportunityId: string;
  companyId: string;
  jobDocuments: ArtifactMeta[];
  docRef: DocRef | null;
  basePath: string;
  stages: StageRow[]; // position-sorted; prepGroups sorts its own copy again regardless
  slug: string;
  userHash: string;
}): Promise<React.ReactElement> {
  const groups = prepGroups(props.jobDocuments, props.stages);
  const selected = selectDoc(groups, props.docRef);
  const stageOptions = props.stages.map((stage) => ({ id: stage.id, label: stage.label }));

  // One Write action per stage that has an interview: never Saved, Applied or Offer.
  const writer = (
    <GenerateSection
      s={props.s}
      opportunityId={props.opportunityId}
      entries={props.stages
        .filter((stage) => Object.prototype.hasOwnProperty.call(QUESTION_COUNTS, stage.kind))
        .map((stage) => ({
          task: "question_bank" as const,
          documentKey: questionBankKey(stage.label),
          stageId: stage.id,
          stageLabel: stage.label,
        }))}
    />
  );

  const bridgePanel = <BridgePanel slug={props.slug} opportunityId={props.opportunityId} stages={stageOptions} />;

  // The hub sits above the document list and read-only view. With no
  // document at all, the hub's own empty state is the whole tab.
  const hub = (
    <PrepHub
      s={props.s}
      opportunityId={props.opportunityId}
      slug={props.slug}
      userHash={props.userHash}
      docs={props.jobDocuments}
      stages={props.stages}
      docRef={props.docRef}
      basePath={props.basePath}
    />
  );

  // Debriefs sit under the hub: they feed the marks and banks the hub shows.
  const debriefs = <DebriefsBlock slug={props.slug} rows={await listDebriefRows(props.s, props.opportunityId, new Date())} />;

  if (selected === null) {
    return (
      <section aria-label="Prep" className="flex flex-col gap-4 py-4">
        {bridgePanel}
        {writer}
        {hub}
        {debriefs}
      </section>
    );
  }

  const selectedRef: DocRef = { scope: "opportunity", key: selected.key };
  const doc = (await getDocument(
    props.s,
    { opportunityId: props.opportunityId, companyId: props.companyId },
    selectedRef,
  ))!;
  const stageLabel = stageOptions.find((st) => st.id === doc.current.stageId)?.label ?? null;

  return (
    <section aria-label="Prep" className="flex flex-col gap-4 py-4">
      {bridgePanel}
      {writer}
      {hub}
      {debriefs}
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <div className="md:w-64 md:shrink-0">
          <DocumentList
            label="Prep documents"
            groups={groups}
            selected={selectedRef}
            basePath={props.basePath}
            tab="prep"
          />
        </div>
        <div className="min-w-0 md:flex-1">
          <DocumentView
            doc={doc.current}
            companyName={null}
            stageLabel={stageLabel}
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
                target={{ mode: "version", scope: "opportunity", key: selected.key }}
                defaultKind={doc.current.kind}
                stages={stageOptions}
                initial={{ title: doc.current.title, kind: doc.current.kind, stageId: doc.current.stageId }}
                label="Paste a new version"
                ariaLabel={`Paste a new version of ${doc.current.title}`}
                variant="outline"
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
