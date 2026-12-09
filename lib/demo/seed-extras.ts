// Fills a demo copy beyond the six seed jobs: company details, eight more
// jobs, people, notes, calls, documents, messages and Feed roles. The content is in
// content.ts; this file only writes it through the app's own functions.
import type { OpportunityRow, Scoped } from "@/lib/db/scoped";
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
import { dedupeHash } from "@/lib/intake/dedupe";
import { FIT_VERSION } from "@/lib/fit/stored";
import type { Result } from "@/lib/result";
import { markQuestion } from "@/lib/prep/marks";
import { setSpeakOn } from "@/lib/prep/settings";
import { setSpeakCheck } from "@/lib/speak/checks";
import { speakItemKey } from "@/lib/speak/keys";
import { DEMO_COMPANIES, DEMO_FEED, DEMO_JOBS, DEMO_JOB_EXTRAS, DEMO_PREP_MARKS, DEMO_RESEARCH, DEMO_SPEAK_CHECKS, type DemoJobExtras } from "./content";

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

/** Run after seedJobs: it adds to the companies and jobs that seed created. */
export async function seedDemoExtras(s: Scoped, now = new Date()) {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

  for (const job of DEMO_JOBS) {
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
          ...(job.postingMd ? { postingText: job.postingMd } : {}),
          ...(job.comp ? { compMin: job.comp.min, compMax: job.comp.max, compCurrency: job.comp.currency } : {}),
        },
        daysAgo(job.createdDaysAgo),
      ),
      `create ${label}`,
    );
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

  const companies = await s.company.list();
  const companyNamed = (name: string) => {
    const company = companies.find((row) => row.name === name);
    if (!company) throw new Error(`seed: no company named ${name}`);
    return company;
  };

  for (const extras of DEMO_JOB_EXTRAS) {
    const jobs = await s.opportunity.listByCompany(companyNamed(extras.companyName).id);
    const job = jobs.find((row) => row.roleTitle === extras.roleTitle);
    if (!job) throw new Error(`seed: no job ${extras.roleTitle} at ${extras.companyName}`);
    await addExtras(s, job, extras, now);
  }

  const markedJob = (await s.opportunity.listByCompany(companyNamed(DEMO_PREP_MARKS.companyName).id)).find(
    (row) => row.roleTitle === DEMO_PREP_MARKS.roleTitle,
  );
  if (!markedJob) throw new Error(`seed: no job ${DEMO_PREP_MARKS.roleTitle} at ${DEMO_PREP_MARKS.companyName}`);
  const questions = await s.prepQuestion.listForJob(markedJob.id);
  for (const mark of DEMO_PREP_MARKS.marks) {
    const question = questions.find((row) => row.section === mark.section && row.number === mark.number);
    if (!question) throw new Error(`seed: no question ${mark.number} in ${mark.section}`);
    unwrap(
      await markQuestion(
        s,
        { scope: "job", opportunityId: markedJob.id, questionKey: question.questionKey, level: mark.level, markedAt: daysAgo(2), drilled: false },
        now,
      ),
      `mark ${mark.section} ${mark.number}`,
    );
  }

  for (const details of DEMO_COMPANIES) {
    await s.company.update(companyNamed(details.name).id, {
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
            reviewCheckedAt: daysAgo(details.review.checkedDaysAgo),
          }
        : {}),
    });
  }

  for (const doc of DEMO_RESEARCH) {
    unwrap(
      await pasteCompanyArtifact(
        s,
        companyNamed(doc.companyName).id,
        { target: { mode: "new" }, title: doc.title, kind: "research", bodyMd: doc.bodyMd },
        now,
      ),
      `paste research on ${doc.companyName}`,
    );
  }

  // Say it out loud is on in the demo, with a few clean takes already ticked.
  await setSpeakOn(s, true);
  for (const kind of ["word", "phrase", "fix"] as const) {
    for (const text of DEMO_SPEAK_CHECKS[kind]) {
      unwrap(await setSpeakCheck(s, speakItemKey(kind, text), true, now), `tick ${text}`);
    }
  }

  for (const tracked of DEMO_FEED) {
    const company = companyNamed(tracked.companyName);
    const details = DEMO_COMPANIES.find((row) => row.name === tracked.companyName);
    if (!details) throw new Error(`seed: no details for ${tracked.companyName}`);
    await s.company.update(company.id, { tracked: true });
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
        url: `https://${details.domain}/careers/${index + 1}`,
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
}
