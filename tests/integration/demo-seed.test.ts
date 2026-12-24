import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { DEMO_COMPANY_COUNT, DEMO_JOB_COUNT, seedDemo } from "@/lib/demo/seed";
import { DEMO_COMPANIES, DEMO_FEED, DEMO_JOBS, DEMO_JOB_EXTRAS, DEMO_RESEARCH } from "@/lib/demo/content";
import { DEMO_OVERVIEWS } from "@/lib/demo/overviews";
import { fitCardModel } from "@/lib/fit/card";
import { formatPayRange } from "@/lib/pipeline/pay";
import { parsePreferences } from "@/lib/preferences/schema";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { loadCompanyProfile } from "@/lib/companies/profile";
import { dueSources } from "@/lib/db/system";
import { groupThreads } from "@/lib/messages/threads";
import { loadMePage } from "@/lib/me/load";
import { demoProfileValues } from "@/lib/demo/profile-values";

const now = new Date("2026-12-01T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `demo-seed-${crypto.randomUUID()}@example.com`);
  const s = scoped(db, user.id);
  await seedDemo(s, now);
  return { db, s, close };
}

describe("the demo seed", () => {
  it("fills the board: 14 jobs at eight companies, one open job in every stage, three kinds of close", async () => {
    const { s, close } = await seeded();
    try {
      const board = await s.opportunity.listBoard();
      const closed = await s.opportunity.listClosed();
      expect(DEMO_JOB_COUNT).toBe(14);
      expect(DEMO_COMPANY_COUNT).toBe(8);
      expect(board.length + closed.length).toBe(DEMO_JOB_COUNT);
      expect(new Set([...board, ...closed].map((job) => job.companyName)).size).toBe(DEMO_COMPANY_COUNT);
      expect([...new Set(board.map((job) => job.stage.kind))].sort()).toEqual([...STAGE_KIND_LIST].sort());
      expect(closed.map((job) => job.closedReason).sort()).toEqual(["ghosted", "rejected", "withdrawn"]);
    } finally {
      await close();
    }
  });

  it("brings jobs in by all four routes, with applied jobs from at least three, so Reports can split by source", async () => {
    const { s, close } = await seeded();
    try {
      const jobs = await s.opportunity.listAll();
      const count = (source: string) => jobs.filter((job) => job.source === source).length;
      expect({ url: count("url"), text: count("text"), manual: count("manual"), feed: count("feed") }).toEqual({ url: 3, text: 3, manual: 4, feed: 4 });
      const { loadFunnelFacts } = await import("@/lib/funnel/load");
      const { report } = await loadFunnelFacts(s, "all", now);
      expect(report.reachedBySource.filter((source) => source.reached[1] > 0).length).toBeGreaterThanOrEqual(3);
    } finally {
      await close();
    }
  });

  it("fills every section of the Acme Robotics, Lumen Health and Northwind Labs profiles", async () => {
    const { s, close } = await seeded();
    try {
      const overviews = await loadCompanyOverviews(s, now);
      for (const name of ["Acme Robotics", "Lumen Health", "Northwind Labs"]) {
        const overview = overviews.find((company) => company.name === name)!;
        const profile = (await loadCompanyProfile(s, overview))!;
        expect([name, overview.logoUrl !== null], name).toEqual([name, true]);
        expect(overview.summary, name).not.toBeNull();
        expect(overview.facts, name).toHaveLength(2);
        expect(overview.company.size, name).not.toBeNull();
        expect(overview.tracking, name).not.toBeNull();
        expect(profile.websiteUrl, name).not.toBeNull();
        expect(profile.notesMd?.trim(), name).toBeTruthy();
        expect(profile.openRoles.length, name).toBeGreaterThan(0);
        expect(profile.jobs.length, name).toBeGreaterThan(0);
        expect(profile.people.length, name).toBeGreaterThan(1);
        expect(profile.research.length, name).toBeGreaterThan(0);
        expect(profile.review?.summaryMd, name).toBeTruthy();
        expect(profile.review?.rating, name).toBeGreaterThanOrEqual(1);
        expect(profile.review?.source, name).toBeTruthy();
        expect(profile.review?.checkedAt?.getTime(), name).toBeLessThan(now.getTime());
      }
      // The other demo companies keep the Reviews empty state on show.
      const others = overviews.filter((company) => !["Acme Robotics", "Lumen Health", "Northwind Labs"].includes(company.name));
      expect(others.length).toBeGreaterThan(0);
      for (const overview of others) {
        expect((await loadCompanyProfile(s, overview))!.review, overview.name).toBeNull();
      }
    } finally {
      await close();
    }
  });

  it("gives every company its details, and leaves exactly one without a description", async () => {
    const { s, close } = await seeded();
    try {
      const overviews = await loadCompanyOverviews(s, now);
      expect(overviews.map((company) => company.name).sort()).toEqual(DEMO_COMPANIES.map((company) => company.name).sort());
      for (const details of DEMO_COMPANIES) {
        const overview = overviews.find((company) => company.name === details.name)!;
        expect(overview.summary).toBe(details.summary);
        expect(overview.facts).toEqual([details.industry, details.hq].filter((fact) => fact !== null));
      }
      expect(overviews.filter((company) => company.summary === null).map((company) => company.name)).toEqual(["Quartzline Energy"]);
      // Three companies show a sample logo; the rest show their initials.
      expect(
        overviews.filter((company) => company.logoUrl !== null).map((company) => [company.name, company.logoUrl]),
      ).toEqual([
        ["Acme Robotics", "/demo-logos/acme-robotics.svg"],
        ["Lumen Health", "/demo-logos/lumen-health.svg"],
        ["Northwind Labs", "/demo-logos/northwind-labs.svg"],
      ]);
      expect(overviews.filter((company) => company.research.length > 0).map((company) => company.name).sort()).toEqual(
        DEMO_RESEARCH.map((doc) => doc.companyName).sort(),
      );
      expect(overviews.filter((company) => company.tracking !== null).map((company) => company.name).sort()).toEqual(
        DEMO_FEED.map((tracked) => tracked.companyName).sort(),
      );
    } finally {
      await close();
    }
  });

  it("writes every document in the content, cover letters included, and marks the sent ones sent", async () => {
    const { s, close } = await seeded();
    try {
      const wanted = [...DEMO_JOBS, ...DEMO_JOB_EXTRAS].flatMap((job) => (job.documents ?? []).map((document) => ({ job, document })));
      const all = await s.artifact.listAll();
      const jobDocs = all.filter((artifact) => artifact.opportunityId !== null);
      expect(jobDocs).toHaveLength(wanted.length);
      const letters = jobDocs.filter((artifact) => artifact.kind === "cover_letter");
      expect(letters).toHaveLength(wanted.filter(({ document }) => document.kind === "cover_letter").length);
      expect(letters.length).toBeGreaterThanOrEqual(4);
      expect(jobDocs.filter((artifact) => artifact.sentAt !== null)).toHaveLength(wanted.filter(({ document }) => document.sent).length);
      // A draft stays a draft: the Lumen Health letter was never sent.
      expect(letters.filter((artifact) => artifact.sentAt === null).map((artifact) => artifact.title)).toEqual(["Cover letter, draft"]);
    } finally {
      await close();
    }
  });

  it("schedules calls in the days ahead and links the people in the content", async () => {
    const { s, close } = await seeded();
    try {
      const jobs = [...(await s.opportunity.listBoard()), ...(await s.opportunity.listClosed())];
      const stages = (await Promise.all(jobs.map((job) => s.stage.listForOpportunity(job.id)))).flat();
      const scheduled = stages.filter((stage) => stage.scheduledAt !== null && stage.scheduledAt.getTime() > now.getTime());
      // Three from the content, measured from `now`; the six-job seed adds one, measured from the real clock.
      const fromContent = [...DEMO_JOBS, ...DEMO_JOB_EXTRAS].flatMap((job) => (job.call ? [job.call] : []));
      expect(scheduled.map((stage) => stage.scheduledAt!.getTime())).toEqual(
        expect.arrayContaining(fromContent.map((call) => now.getTime() + call.inDays * DAY)),
      );
      const people = await s.person.listAll();
      const wanted = [...DEMO_JOBS, ...DEMO_JOB_EXTRAS].flatMap((job) => (job.people ?? []).map((person) => person.name));
      expect(people.map((person) => person.name)).toEqual(expect.arrayContaining(wanted));
      expect(people).toHaveLength(wanted.length + 2);
    } finally {
      await close();
    }
  });

  it("files message threads on two jobs, each linked to a person on that job, some of them filed by Claude", async () => {
    const { s, close } = await seeded();
    try {
      const messages = await s.message.listAll();
      const wanted = [...DEMO_JOBS, ...DEMO_JOB_EXTRAS].flatMap((job) => job.messages ?? []);
      expect(messages).toHaveLength(wanted.length);
      expect(new Set(messages.map((m) => m.opportunityId)).size).toBe(2);
      expect(messages.every((m) => m.personId !== null)).toBe(true);
      expect(messages.filter((m) => m.source === "claude").length).toBe(wanted.filter((m) => m.byClaude).length);
      const kestrel = messages.filter((m) => m.counterpart === "Dana Whitlock");
      expect(groupThreads(kestrel)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("shows open roles in the Feed, and none of its sources is ever due for a scan while the copy lives", async () => {
    const { db, s, close } = await seeded();
    try {
      const sources = await s.feedSource.listAll();
      expect(sources).toHaveLength(DEMO_FEED.length);
      const items = await s.feedItem.listAll();
      expect(items).toHaveLength(DEMO_FEED.reduce((sum, tracked) => sum + tracked.roles.length, 0));
      expect(items.every((item) => new URL(item.url).hostname.endsWith(".example"))).toBe(true);
      // A planted positive first: the same query does find a source once its time comes.
      const farAhead = new Date(now.getTime() + 31 * DAY);
      expect(await dueSources(db, farAhead, 10)).toHaveLength(sources.length);
      // A demo copy is deleted after 24 hours; a week is well past that.
      expect(await dueSources(db, new Date(now.getTime() + 7 * DAY), 10)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("fills the Overview of every job: a posting, a pay range and a saved fit score", async () => {
    const { s, close } = await seeded();
    try {
      const jobs = await s.opportunity.listAll();
      expect(DEMO_OVERVIEWS).toHaveLength(DEMO_JOB_COUNT);
      expect(jobs).toHaveLength(DEMO_JOB_COUNT);
      for (const job of jobs) {
        expect(job.postingMd, job.slug).toContain("Fictional posting.");
        expect(job.postingCapturedAt!.getTime(), job.slug).toBeLessThanOrEqual(now.getTime());
        expect(formatPayRange(job.compMin, job.compMax, job.compCurrency), job.slug).toMatch(/^[\d,]+.[\d,]+ (USD|CAD|EUR|GBP)$/);
        // The card shows a stored score with AI off, which is how the demo server runs.
        const card = fitCardModel({ opportunity: job, profile: { headline: null, resumeMd: null, preferences: parsePreferences(null) }, aiOn: false, now });
        expect(card.view, job.slug).toBe("scored");
        expect(card.fit?.score, job.slug).toBe(job.fitScore);
      }
    } finally {
      await close();
    }
  });

  it("uses only reserved addresses", () => {
    expect(DEMO_COMPANIES.every((company) => company.domain.endsWith(".example"))).toBe(true);
  });
});

describe("the demo seed, Say it out loud", () => {
  it("turns the module on with the Quartzline sheet, its banks and some clean takes", async () => {
    const { isSpeakOn } = await import("@/lib/prep/settings");
    const { loadSpeakCounts, loadSource } = await import("@/lib/speak/load");
    const { s, close } = await seeded();
    try {
      expect(await isSpeakOn(s)).toBe(true);
      const counts = await loadSpeakCounts(s);
      expect(counts.words).toEqual({ total: 14, clean: 5 });
      expect(counts.phrases).toEqual({ total: 18, clean: 7 });
      expect(counts.fixes).toEqual({ total: 9, clean: 2 });
      expect(counts.sentences.total).toBeGreaterThan(0);
      expect(counts.long.total).toBe(3);
      expect(counts.listen.total).toBeGreaterThan(0);
      expect(await loadSource(s)).toMatchObject({ roleTitle: "Staff Designer, Grid Tools", companyName: "Quartzline Energy", sheets: 1 });
    } finally {
      await close();
    }
  });

  it("gives the Me page something to show: two prep sections with a shaky mark, and three postings that name a demo skill", async () => {
    const { s, close } = await seeded();
    try {
      await s.profile.upsert(demoProfileValues(now));
      const page = await loadMePage(s);
      expect(page.strengths.prep.filter((row) => row.shaky > 0 && row.section !== "Other questions").length).toBeGreaterThanOrEqual(2);
      expect(page.strengths.prep.some((row) => row.drillHref !== null)).toBe(true);
      expect(page.strengths.marked).toBeGreaterThan(0);
      expect(page.strengths.postings.rows.length).toBeGreaterThanOrEqual(3);
      expect(page.strengths.postings.rows.reduce((total, row) => total + row.count, 0)).toBeGreaterThanOrEqual(3);
    } finally {
      await close();
    }
  });
});
