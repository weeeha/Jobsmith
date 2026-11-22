import { STAGE_KINDS, type StageKind } from "@/lib/pipeline/kinds";
import type { ClosedReason, OpportunitySource } from "@/lib/pipeline/values";
import type { Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { moveOpportunity } from "@/lib/pipeline/move";
import { closeOpportunity, reopenOpportunity } from "@/lib/pipeline/close";
import { markArtifactSent } from "@/lib/artifacts/sent";
import type { FunnelInput, FunnelJobRow, FunnelStageRow, FunnelWindow, SentDocumentRow } from "@/lib/funnel/types";

export const FUNNEL_NOW = new Date("2026-11-20T12:00:00Z");
export const FUNNEL_TZ = "UTC";

/** A 2026 date, MM-DD, at noon UTC. */
export function at(monthDay: string): Date {
  return new Date(`2026-${monthDay}T12:00:00Z`);
}

type Visit = { kind: StageKind; on: string };
type End = { reason: ClosedReason; on: string };
type JobSpec = {
  n: number;
  company: string;
  source: OpportunitySource;
  saved: string;
  /** Stages entered after Saved, in order. A kind left out in between was skipped. */
  visits: Visit[];
  end?: End;
  /** J12: reopened on this day and moved back to this kind the same day. */
  reopen?: { on: string; backTo: StageKind };
  cv?: boolean;
  coverLetter?: boolean;
};

// The table in docs/superpowers/plans/2026-11-21-jobsmith-debrief/m29-funnel.md.
export const FUNNEL_SPECS: JobSpec[] = [
  { n: 1, company: "Northwind Traders", source: "url", saved: "09-01", cv: true,
    visits: [{ kind: "applied", on: "09-02" }, { kind: "recruiter_screen", on: "09-09" }, { kind: "hiring_manager", on: "09-16" }, { kind: "panel_final", on: "09-23" }, { kind: "offer", on: "10-01" }],
    end: { reason: "accepted", on: "10-05" } },
  { n: 2, company: "Northwind Traders", source: "url", saved: "09-03", cv: true,
    visits: [{ kind: "applied", on: "09-05" }, { kind: "recruiter_screen", on: "09-12" }, { kind: "hiring_manager", on: "09-20" }],
    end: { reason: "rejected", on: "09-27" } },
  { n: 3, company: "Northwind Traders", source: "text", saved: "09-04",
    visits: [{ kind: "applied", on: "09-06" }], end: { reason: "rejected", on: "09-20" } },
  { n: 4, company: "Adatum Works", source: "text", saved: "09-08",
    visits: [{ kind: "applied", on: "09-10" }], end: { reason: "ghosted", on: "10-25" } },
  { n: 5, company: "Adatum Works", source: "text", saved: "09-10", visits: [{ kind: "applied", on: "09-11" }] },
  { n: 6, company: "Tailspin Studio", source: "manual", saved: "09-15", visits: [{ kind: "applied", on: "11-01" }] },
  { n: 7, company: "Tailspin Studio", source: "manual", saved: "09-20",
    visits: [{ kind: "applied", on: "09-21" }, { kind: "recruiter_screen", on: "10-01" }],
    end: { reason: "withdrawn", on: "10-05" } },
  { n: 8, company: "Harbor Lane", source: "url", saved: "10-01", coverLetter: true,
    visits: [{ kind: "applied", on: "10-02" }, { kind: "recruiter_screen", on: "10-09" }, { kind: "hiring_manager", on: "10-16" }, { kind: "portfolio_case", on: "10-30" }] },
  { n: 9, company: "Maple Row", source: "feed", saved: "10-05", visits: [], end: { reason: "withdrawn", on: "10-10" } },
  { n: 10, company: "Maple Row", source: "feed", saved: "10-06", visits: [] },
  { n: 11, company: "Cedar Hill", source: "manual", saved: "10-12", cv: true,
    visits: [{ kind: "applied", on: "10-14" }, { kind: "hiring_manager", on: "10-24" }] },
  { n: 12, company: "Cedar Hill", source: "manual", saved: "10-15",
    visits: [{ kind: "applied", on: "10-16" }, { kind: "recruiter_screen", on: "10-23" }, { kind: "hiring_manager", on: "10-30" }],
    end: { reason: "rejected", on: "11-05" }, reopen: { on: "11-06", backTo: "recruiter_screen" } },
];

const KIND_ORDER = STAGE_KINDS.map((k) => k.kind) as StageKind[];
const jobId = (n: number) => `j${n}`;
const stageId = (n: number, kind: StageKind) => `j${n}-${kind}`;

/** The plain rows for the table: no database, ids like "j1" and "j1-saved". */
export function buildFunnelInput(window: FunnelWindow, searchStartedOn: string | null = null): FunnelInput {
  const jobs: FunnelJobRow[] = [];
  const stages: FunnelStageRow[] = [];
  const lastEventAt = new Map<string, Date>();
  const sentKinds: SentDocumentRow[] = [];

  for (const spec of FUNNEL_SPECS) {
    const closedHere = spec.end !== undefined && !spec.reopen;
    const order: Visit[] = [{ kind: "saved", on: spec.saved }, ...spec.visits];
    const lastKind = order[order.length - 1].kind;
    const currentKind = spec.reopen ? spec.reopen.backTo : lastKind;
    const entered = new Map<StageKind, Date>(order.map((v) => [v.kind, at(v.on)]));
    const furthest = Math.max(...order.map((v) => KIND_ORDER.indexOf(v.kind)));

    jobs.push({
      id: jobId(spec.n),
      companyId: `c-${spec.company}`,
      companyName: spec.company,
      source: spec.source,
      createdAt: at(spec.saved),
      status: closedHere ? "closed" : "active",
      closedReason: closedHere ? spec.end!.reason : null,
      closedAt: closedHere ? at(spec.end!.on) : null,
      closedStageId: closedHere ? stageId(spec.n, lastKind) : null,
      currentStageId: stageId(spec.n, currentKind),
    });

    KIND_ORDER.forEach((kind, position) => {
      const when = entered.get(kind) ?? null;
      const visitIndex = order.findIndex((v) => v.kind === kind);
      const next = visitIndex >= 0 ? order[visitIndex + 1] : undefined;
      // A reopen moves the job back, which clears completion from there on.
      const completes = next !== undefined && (!spec.reopen || position < KIND_ORDER.indexOf(spec.reopen.backTo));
      const skipped = when === null && position < furthest;
      stages.push({
        id: stageId(spec.n, kind),
        opportunityId: jobId(spec.n),
        kind,
        position,
        status: skipped ? "skipped" : completes ? "done" : "upcoming",
        enteredAt: when,
        completedAt: completes ? at(next!.on) : null,
      });
    });

    const dates = [...order.map((v) => v.on)];
    if (spec.end) dates.push(spec.end.on);
    if (spec.reopen) dates.push(spec.reopen.on);
    lastEventAt.set(jobId(spec.n), at(dates.sort().at(-1)!));

    if (spec.cv) sentKinds.push({ opportunityId: jobId(spec.n), kind: "cv" });
    if (spec.coverLetter) sentKinds.push({ opportunityId: jobId(spec.n), kind: "cover_letter" });
  }

  return { now: FUNNEL_NOW, timeZone: FUNNEL_TZ, window, searchStartedOn, jobs, stages, lastEventAt, sentKinds };
}

/** The same twelve jobs written through the real pipeline functions. Returns job ids by number. */
export async function seedFunnelSearch(s: Scoped): Promise<Map<number, string>> {
  const ids = new Map<number, string>();
  for (const spec of FUNNEL_SPECS) {
    const created = await createOpportunity(
      s,
      { companyName: spec.company, roleTitle: `Product Designer ${spec.n}`, source: spec.source },
      at(spec.saved),
      { allowDuplicate: true },
    );
    if (!created.ok) throw new Error(`seed J${spec.n}: ${created.message}`);
    const id = created.data.id;
    ids.set(spec.n, id);

    for (const v of spec.visits) {
      const moved = await moveOpportunity(s, id, { kind: v.kind }, at(v.on));
      if (!moved.ok) throw new Error(`seed J${spec.n} move ${v.kind}: ${moved.message}`);
    }

    const documents = [
      { wanted: spec.cv, key: "cv", kind: "cv", title: "CV" },
      { wanted: spec.coverLetter, key: "cover-letter", kind: "cover_letter", title: "Cover letter" },
    ] as const;
    for (const doc of documents) {
      if (!doc.wanted) continue;
      const row = await s.artifact.insert({
        opportunityId: id, companyId: null, stageId: null, key: doc.key, version: 1, kind: doc.kind, title: doc.title,
        bodyMd: `# ${doc.title}`, contentHash: `h-${spec.n}-${doc.key}`, sourceHash: `h-${spec.n}-${doc.key}`, origin: "pushed",
      });
      const sentOn = at(spec.visits[0]?.on ?? spec.saved);
      if (spec.n === 1) {
        // Apply records the export format and id as well.
        await s.artifact.update(row.id, { sentAt: sentOn });
        await s.event.insert({
          opportunityId: id, kind: "document_sent", occurredAt: sentOn,
          meta: { key: doc.key, version: 1, title: doc.title, format: "pdf", exportId: "export-j1" },
        });
      } else {
        const sent = await markArtifactSent(s, id, doc.key, 1, sentOn);
        if (!sent.ok) throw new Error(`seed J${spec.n} sent ${doc.key}: ${sent.message}`);
      }
    }

    if (spec.end) {
      const closed = await closeOpportunity(s, id, spec.end.reason, at(spec.end.on));
      if (!closed.ok) throw new Error(`seed J${spec.n} close: ${closed.message}`);
    }
    if (spec.reopen) {
      const reopened = await reopenOpportunity(s, id, at(spec.reopen.on));
      if (!reopened.ok) throw new Error(`seed J${spec.n} reopen: ${reopened.message}`);
      const back = await moveOpportunity(s, id, { kind: spec.reopen.backTo }, at(spec.reopen.on));
      if (!back.ok) throw new Error(`seed J${spec.n} move back: ${back.message}`);
    }
  }
  return ids;
}
