// Writes a demo copy: company details, the six seed jobs and eight more, with
// people, notes, calls, documents, messages and Feed roles. The content is in
// content.ts and overviews.ts; this file only writes it through the app's own
// functions, as tasks that seed.ts runs a few at a time.
import type { CompanyRow, OpportunityRow, Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { placeOpportunity } from "@/lib/pipeline/place";
import { closeOpportunity } from "@/lib/pipeline/close";
import { scheduleStage } from "@/lib/pipeline/schedule";
import { addNote } from "@/lib/pipeline/notes";
import { addPersonToOpportunity } from "@/lib/people";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { pasteCompanyArtifact } from "@/lib/artifacts/company";
import { markArtifactSent } from "@/lib/artifacts/sent";
import { addMessage, messageInputSchema } from "@/lib/messages";
import { companyNameKey } from "@/lib/companies/name-key";
import { dedupeHash } from "@/lib/intake/dedupe";
import { FIT_VERSION } from "@/lib/fit/stored";
import type { Result } from "@/lib/result";
import { markQuestion } from "@/lib/prep/marks";
import { setSpeakOn } from "@/lib/prep/settings";
import { setSpeakCheck } from "@/lib/speak/checks";
import { speakItemKey } from "@/lib/speak/keys";
import {
  DEMO_COMPANIES,
  DEMO_FEED,
  DEMO_JOBS,
  DEMO_JOB_EXTRAS,
  DEMO_PREP_MARKS,
  DEMO_RESEARCH,
  DEMO_SPEAK_CHECKS,
  type DemoJob,
  type DemoJobExtras,
} from "./content";
import { demoOverview } from "./overviews";
import { SEED_JOBS } from "./seed-jobs";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/**
 * A demo copy lives 24 hours, so a first scan this far out never runs for
 * one. The seeded sources point at `.example` addresses, which cannot
 * resolve; this keeps the scheduler from trying them at all.
 */
const NEVER_SCANNED_DAYS = 30;

function unwrap<T>(result: Result<T, string>, what: string): T {
  if (!result.ok) {
    throw new Error(`seed: ${what} failed: ${result.code}: ${result.message}`);
  }
  return result.data;
}

async function addExtras(s: Scoped, job: Pick<OpportunityRow, "id">, extras: DemoJobExtras, now: Date) {
  const label = `${extras.roleTitle} at ${extras.companyName}`;
  const stages = await s.stage.listForOpportunity(job.id);
  const stageId = (kind: string) => {
    const stage = stages.find((st) => st.kind === kind);
    if (!stage) throw new Error(`seed: ${label} has no ${kind} stage`);
    return stage.id;
  };

  if (extras.call) {
    const scheduledAt = new Date(now.getTime() + extras.call.inDays * DAY);
    unwrap(
      await scheduleStage(s, job.id, stageId(extras.call.stage), { scheduledAt, format: extras.call.format }, now),
      `schedule a call for ${label}`,
    );
  }
  for (const person of extras.people ?? []) {
    unwrap(await addPersonToOpportunity(s, job.id, person), `add ${person.name} to ${label}`);
  }
  for (const [index, note] of (extras.notes ?? []).entries()) {
    // Newest first in the list: the first note written is the oldest.
    const at = new Date(now.getTime() - ((extras.notes?.length ?? 0) - index) * DAY);
    unwrap(await addNote(s, job.id, note, at), `add a note to ${label}`);
  }
  for (const document of extras.documents ?? []) {
    const pasted = unwrap(
      await pasteArtifact(
        s,
        job.id,
        {
          target: { mode: "new" },
          title: document.title,
          kind: document.kind,
          stageId: document.forStage ? stageId(document.forStage) : null,
          bodyMd: document.bodyMd,
        },
        now,
      ),
      `paste ${document.title} on ${label}`,
    );
    if (document.sent) {
      unwrap(await markArtifactSent(s, job.id, pasted.key, pasted.version, now), `mark ${document.title} sent on ${label}`);
    }
  }
  for (const [index, message] of (extras.messages ?? []).entries()) {
    const input = messageInputSchema.parse({
      direction: message.direction,
      channel: message.channel,
      personName: message.person,
      subject: message.subject,
      bodyMd: message.bodyMd,
      sentAt: new Date(now.getTime() - message.hoursAgo * HOUR).toISOString(),
      // A made-up mail id, as the bridge would pass for a filed email.
      externalId: message.byClaude ? `<demo-${job.id}-${index}@mail.example>` : undefined,
    });
    unwrap(await addMessage(s, job.id, input, message.byClaude ? "claude" : "manual"), `file a message on ${label}`);
  }
}

/** The posting, the pay and the saved fit score a job's Overview shows. */
async function addOverview(s: Scoped, job: Pick<OpportunityRow, "id">, companyName: string, roleTitle: string, capturedAt: Date) {
  const { postingMd, comp, fit } = demoOverview(companyName, roleTitle);
  await s.opportunity.update(job.id, {
    postingMd,
    postingCapturedAt: capturedAt,
    compMin: comp.min,
    compMax: comp.max,
    compCurrency: comp.currency,
    fitStatus: "done",
    fitScore: fit.score,
    fit: { v: FIT_VERSION, ...fit, modelId: "demo-seed", scoredAt: capturedAt.toISOString() },
  });
}

/** Every company with its details. Runs first, so no two jobs race to create the same company. */
export function companyTasks(s: Scoped, now: Date): (() => Promise<void>)[] {
  const tracked = new Set(DEMO_FEED.map((row) => row.companyName));
  return DEMO_COMPANIES.map((details) => async () => {
    await s.company.insert({
      name: details.name,
      nameKey: companyNameKey(details.name),
      tracked: tracked.has(details.name),
      domain: details.domain,
      careersUrl: `https://${details.domain}/careers`,
      industry: details.industry,
      hq: details.hq,
      size: details.size,
      summary: details.summary,
      notesMd: details.notesMd ?? null,
      ...(details.review
        ? {
            reviewSummaryMd: details.review.summaryMd,
            reviewRating: details.review.rating,
            reviewSource: details.review.source,
            reviewCheckedAt: new Date(now.getTime() - details.review.checkedDaysAgo * DAY),
          }
        : {}),
    });
  });
}

/** Every job, each task writing one job from start to finish. Needs the companies. */
export function jobTasks(s: Scoped, now: Date): (() => Promise<void>)[] {
  return [
    ...SEED_JOBS.map((job) => async () => {
      const created = await job.seed(s);
      await addOverview(s, created, job.companyName, job.roleTitle, now);
      const extras = DEMO_JOB_EXTRAS.find((row) => row.companyName === job.companyName && row.roleTitle === job.roleTitle);
      if (extras) await addExtras(s, created, extras, now);
      if (job.companyName === DEMO_PREP_MARKS.companyName && job.roleTitle === DEMO_PREP_MARKS.roleTitle) {
        await addPrepMarks(s, created, now);
      }
    }),
    ...DEMO_JOBS.map((job) => () => seedDemoJob(s, job, now)),
  ];
}

async function seedDemoJob(s: Scoped, job: DemoJob, now: Date) {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
  const label = `${job.roleTitle} at ${job.companyName}`;
  const created = unwrap(
    await createOpportunity(
      s,
      {
        companyName: job.companyName,
        roleTitle: job.roleTitle,
        location: job.location,
        workMode: job.workMode,
        ...(job.source ? { source: job.source } : {}),
      },
      daysAgo(job.createdDaysAgo),
    ),
    `create ${label}`,
  );
  await addOverview(s, created, job.companyName, job.roleTitle, daysAgo(job.createdDaysAgo));
  if (job.stage !== "saved") {
    const appliedDaysAgo = job.appliedDaysAgo ?? job.createdDaysAgo;
    // A job that went past Applied got there partway between applying and
    // today, or the day before it was closed.
    const movedDaysAgo = job.closed ? job.closed.daysAgo + 1 : Math.floor(appliedDaysAgo / 2);
    unwrap(
      await placeOpportunity(s, created.id, job.stage, { appliedAt: daysAgo(appliedDaysAgo), now: daysAgo(movedDaysAgo) }),
      `place ${label}`,
    );
  }
  await addExtras(s, created, job, now);
  // Closed last: a closed job takes no new call, person or document.
  if (job.closed) {
    unwrap(await closeOpportunity(s, created.id, job.closed.reason, daysAgo(job.closed.daysAgo)), `close ${label}`);
  }
}

async function addPrepMarks(s: Scoped, job: Pick<OpportunityRow, "id">, now: Date) {
  const markedAt = new Date(now.getTime() - 2 * DAY);
  const questions = await s.prepQuestion.listForJob(job.id);
  for (const mark of DEMO_PREP_MARKS.marks) {
    const question = questions.find((row) => row.section === mark.section && row.number === mark.number);
    if (!question) throw new Error(`seed: no question ${mark.number} in ${mark.section}`);
    unwrap(
      await markQuestion(
        s,
        { scope: "job", opportunityId: job.id, questionKey: question.questionKey, level: mark.level, markedAt, drilled: false },
        now,
      ),
      `mark ${mark.section} ${mark.number}`,
    );
  }
}

/** Company research, the ticked speaking lines and the Feed. Needs the companies. */
export async function restTasks(s: Scoped, now: Date): Promise<(() => Promise<void>)[]> {
  const companies = await s.company.list();
  const companyNamed = (name: string) => {
    const company = companies.find((row) => row.name === name);
    if (!company) throw new Error(`seed: no company named ${name}`);
    return company;
  };

  return [
    ...DEMO_RESEARCH.map((doc) => async () => {
      unwrap(
        await pasteCompanyArtifact(
          s,
          companyNamed(doc.companyName).id,
          { target: { mode: "new" }, title: doc.title, kind: "research", bodyMd: doc.bodyMd },
          now,
        ),
        `paste research on ${doc.companyName}`,
      );
    }),
    // Say it out loud is on in the demo, with a few clean takes already ticked.
    async () => {
      await setSpeakOn(s, true);
    },
    ...(["word", "phrase", "fix"] as const).map((kind) => async () => {
      for (const text of DEMO_SPEAK_CHECKS[kind]) {
        unwrap(await setSpeakCheck(s, speakItemKey(kind, text), true, now), `tick ${text}`);
      }
    }),
    ...DEMO_FEED.map((tracked) => () => seedFeed(s, companyNamed(tracked.companyName), tracked, now)),
  ];
}

async function seedFeed(s: Scoped, company: CompanyRow, tracked: (typeof DEMO_FEED)[number], now: Date) {
  const scannedAt = new Date(now.getTime() - 2 * HOUR);
  const source = await s.feedSource.insert({
    kind: "company",
    companyId: company.id,
    lastScanAt: scannedAt,
    lastSuccessAt: scannedAt,
    nextScanAt: new Date(now.getTime() + NEVER_SCANNED_DAYS * DAY),
    listedCount: tracked.roles.length,
  });
  for (const [index, role] of tracked.roles.entries()) {
    const firstSeenAt = new Date(now.getTime() - role.seenHoursAgo * HOUR);
    await s.feedItem.insert({
      sourceId: source.id,
      companyId: company.id,
      externalId: `demo-${index + 1}`,
      url: `https://${company.domain}/careers/${index + 1}`,
      companyName: company.name,
      roleTitle: role.roleTitle,
      location: role.location,
      workMode: role.workMode,
      postingMd: role.postingMd,
      state: role.state,
      fitStatus: role.fit ? "done" : "none",
      fitScore: role.fit?.score ?? null,
      fit: role.fit ? { v: FIT_VERSION, ...role.fit, modelId: "demo-seed", scoredAt: firstSeenAt.toISOString() } : null,
      firstSeenAt,
      lastSeenAt: scannedAt,
      listingHash: "0".repeat(16),
      dedupeHash: dedupeHash({ companyName: company.name, roleTitle: role.roleTitle, location: role.location }),
    });
  }
}
