import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { addJob } from "@/lib/intake/add-job";
import { encodeDraft } from "@/lib/intake/form";
import { readablePage } from "@/lib/intake/readable";
import { fakeGuardedFetch, readFixture } from "../helpers/intake";
import { createFakeDriver } from "@/lib/ai/fake";
import type { AiDriver } from "@/lib/ai/driver";
import { matchAtsUrl, atsApiRequest } from "@/lib/intake/ats/match";
import type { AddJobDeps } from "@/lib/intake/deps";
import { MAX_POSTING_CHARS } from "@/lib/intake/values";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { parsePack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";
import type { ResolvedPosting } from "@/lib/intake/resolve";
import { dbMeter } from "@/lib/credits/meter";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";

// readablePage is wrapped in a real vi.fn() (default behavior: the actual
// reader), so every other test below still reads a real page; only the one
// throw test overrides it, and mockImplementationOnce reverts to the real
// reader right after.
vi.mock("@/lib/intake/readable", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/intake/readable")>();
  return { ...actual, readablePage: vi.fn(actual.readablePage) };
});

const NOW = new Date("2026-09-19T12:00:00.000Z");

function deps(overrides: Partial<AddJobDeps>): AddJobDeps {
  return { fetch: fakeGuardedFetch({}), ai: null, now: () => NOW, requestId: "test-request", ...overrides };
}

describe("addJob", () => {
  it("creates a job straight from the Greenhouse fixture with no AI driver, tagging the company with its ATS", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "gh@example.com");
      const s = scoped(db, user.id);
      const ghJson = readFixture("greenhouse-job.json");
      const ghUrl = (JSON.parse(ghJson) as { absolute_url: string }).absolute_url;
      const request = atsApiRequest(matchAtsUrl(ghUrl)!);
      const fetch = fakeGuardedFetch({ [request.url]: { contentType: "json", body: ghJson } });

      const result = await addJob(s, user.id, { sourceUrl: ghUrl }, deps({ fetch }));

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      expect(result.note).toBe("none");
      const opportunity = await s.opportunity.getById(result.id);
      expect(opportunity).toMatchObject({
        roleTitle: "Senior Product Designer",
        location: "Rotterdam, Netherlands (Hybrid)",
        workMode: "hybrid",
        source: "url",
        sourceUrl: ghUrl,
        needsReview: false,
      });
      expect(opportunity?.postingMd).toContain("## About the role");
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ name: "Northwind Traders", atsKind: "greenhouse", atsOrg: "northwindtraders" });
    } finally {
      await close();
    }
  });

  it("a Greenhouse EU link adds a job and tags the company eu", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "gh-eu@example.com");
      const s = scoped(db, user.id);
      const ghJson = readFixture("greenhouse-job.json");
      const euUrl = "https://job-boards.eu.greenhouse.io/northwindtraders/jobs/4000000001";
      const request = atsApiRequest(matchAtsUrl(euUrl)!);
      const fetch = fakeGuardedFetch({ [request.url]: { contentType: "json", body: ghJson } });
      const result = await addJob(s, user.id, { sourceUrl: euUrl }, deps({ fetch }));
      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      const opportunity = await s.opportunity.getById(result.id);
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwindtraders", atsRegion: "eu" });
    } finally {
      await close();
    }
  });

  it("creates a job from the labeled pasted-posting fixture through the fake driver, with no review flag", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "paste@example.com");
      const s = scoped(db, user.id);
      const text = readFixture("pasted-posting.txt");

      const result = await addJob(s, user.id, { postingText: text }, deps({ ai: createFakeDriver() }));

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      expect(result.note).toBe("none");
      const opportunity = await s.opportunity.getById(result.id);
      expect(opportunity).toMatchObject({ roleTitle: "Product Designer", location: "Rotterdam", workMode: "hybrid", source: "text", needsReview: false });
    } finally {
      await close();
    }
  });

  it("pasted plain text with no AI gives needs_details ai_off; resubmitting with typed fields and the draft creates the job flagged for review", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "plain@example.com");
      const s = scoped(db, user.id);
      const text = readFixture("pasted-posting-plain.txt");
      const d = deps({});

      const first = await addJob(s, user.id, { postingText: text }, d);
      expect(first.kind).toBe("needs_details");
      if (first.kind !== "needs_details") throw new Error("expected needs_details");
      expect(first.reason).toBe("ai_off");
      expect([...first.missing].sort()).toEqual(["companyName", "roleTitle"]);

      const draft = encodeDraft(first.draft);
      const second = await addJob(
        s,
        user.id,
        { postingText: text, companyName: "Northwind Traders", roleTitle: "Product Designer", draft },
        d,
      );
      expect(second.kind).toBe("added");
      if (second.kind !== "added") throw new Error("expected added");
      expect(second.note).toBe("review");
      expect((await s.opportunity.getById(second.id))?.needsReview).toBe(true);
    } finally {
      await close();
    }
  });

  it("a page link with no AI gives needs_details ai_off; resubmitting with typed fields and the draft reuses it without a second fetch", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "page@example.com");
      const s = scoped(db, user.id);
      const html = readFixture("job-page-no-jsonld.html");
      const url = "https://example.org/careers/product-designer";
      const fetch = fakeGuardedFetch({ [url]: { contentType: "html", body: html } });
      const d = deps({ fetch });

      const first = await addJob(s, user.id, { sourceUrl: url }, d);
      expect(first.kind).toBe("needs_details");
      if (first.kind !== "needs_details") throw new Error("expected needs_details");
      expect(fetch.calls).toHaveLength(1);

      const draft = encodeDraft(first.draft);
      const second = await addJob(
        s,
        user.id,
        { sourceUrl: url, companyName: "Northwind Traders", roleTitle: "Product Designer, Warehouse Tools", draft },
        d,
      );
      expect(second.kind).toBe("added");
      if (second.kind !== "added") throw new Error("expected added");
      const opportunity = await s.opportunity.getById(second.id);
      expect(opportunity?.postingMd).toContain("## What you will do");
      expect(fetch.calls).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("a LinkedIn link with typed company and role saves the link only, with no posting snapshot", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "linkedin@example.com");
      const s = scoped(db, user.id);

      const result = await addJob(
        s,
        user.id,
        { sourceUrl: "https://www.linkedin.com/jobs/view/1000000001/", companyName: "Northwind Traders", roleTitle: "Product Designer" },
        deps({}),
      );

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      expect(result.note).toBe("link_only");
      const opportunity = await s.opportunity.getById(result.id);
      expect(opportunity).toMatchObject({ source: "manual", sourceUrl: "https://www.linkedin.com/jobs/view/1000000001/", needsReview: false });
      expect(opportunity?.postingMd).toBeNull();
    } finally {
      await close();
    }
  });

  it("a link whose reader throws, with typed company and role, saves the link only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "readerthrows@example.com");
      const s = scoped(db, user.id);
      const html = readFixture("job-page-no-jsonld.html");
      const url = "https://example.org/careers/reader-throws";
      const fetch = fakeGuardedFetch({ [url]: { contentType: "html", body: html } });
      vi.mocked(readablePage).mockImplementationOnce(() => {
        throw new RangeError("Maximum call stack size exceeded");
      });

      const result = await addJob(
        s,
        user.id,
        { sourceUrl: url, companyName: "Northwind Traders", roleTitle: "Product Designer" },
        deps({ fetch }),
      );

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      expect(result.note).toBe("link_only");
      const opportunity = await s.opportunity.getById(result.id);
      expect(opportunity).toMatchObject({ source: "manual", sourceUrl: url });
      expect(opportunity?.postingMd).toBeNull();
    } finally {
      await close();
    }
  });

  it("a link that fails to read, with no typed company or role, gives needs_text and creates nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "failing@example.com");
      const s = scoped(db, user.id);
      const url = "https://example.org/careers/missing";
      const fetch = fakeGuardedFetch({ [url]: "not_found" });

      const result = await addJob(s, user.id, { sourceUrl: url }, deps({ fetch }));

      expect(result).toEqual({ kind: "needs_text", reason: "not_found" });
      expect(await s.opportunity.listBoard()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("warns on a duplicate and creates a second job when add_anyway is set", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "dup@example.com");
      const s = scoped(db, user.id);
      const d = deps({});

      const first = await addJob(s, user.id, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, d);
      expect(first.kind).toBe("added");
      if (first.kind !== "added") throw new Error("expected added");

      const second = await addJob(s, user.id, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, d);
      expect(second.kind).toBe("duplicate");
      if (second.kind !== "duplicate") throw new Error("expected duplicate");
      expect(second.existingSlug).toBe(first.slug);

      const third = await addJob(s, user.id, { companyName: "Northwind Traders", roleTitle: "Product Designer", intent: "add_anyway" }, d);
      expect(third.kind).toBe("added");
      expect(await s.opportunity.listBoard()).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("an invalid draft is ignored and the posting resolves again", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "baddraft@example.com");
      const s = scoped(db, user.id);
      const text = readFixture("pasted-posting.txt");

      const result = await addJob(s, user.id, { postingText: text, draft: "{not valid json" }, deps({ ai: createFakeDriver() }));

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      expect((await s.opportunity.getById(result.id))?.roleTitle).toBe("Product Designer");
    } finally {
      await close();
    }
  });

  it("an oversized Greenhouse posting still becomes a job, its stored posting cut to MAX_POSTING_CHARS", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ghbig@example.com");
      const s = scoped(db, user.id);
      const base = JSON.parse(readFixture("greenhouse-job.json")) as { absolute_url: string };
      const hugeContent = `<p>${"word ".repeat(50_000)}</p>`;
      const ghUrl = base.absolute_url;
      const request = atsApiRequest(matchAtsUrl(ghUrl)!);
      const fetch = fakeGuardedFetch({
        [request.url]: { contentType: "json", body: JSON.stringify({ ...base, content: hugeContent }) },
      });

      const result = await addJob(s, user.id, { sourceUrl: ghUrl }, deps({ fetch }));

      expect(result.kind).toBe("added");
      if (result.kind !== "added") throw new Error("expected added");
      const opportunity = await s.opportunity.getById(result.id);
      expect(opportunity?.postingMd?.length).toBeLessThanOrEqual(MAX_POSTING_CHARS);
    } finally {
      await close();
    }
  });

  it("a createOpportunity invalid result (a draft whose empty location passes decode but fails create) surfaces as invalid, never duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "badcreate@example.com");
      const s = scoped(db, user.id);
      const posting: ResolvedPosting = {
        source: "text",
        via: "text",
        sourceUrl: null,
        bodyMd: "Some role details.",
        fields: {
          companyName: "Northwind Traders",
          roleTitle: "Product Designer",
          location: "",
          workMode: null,
          compMin: null,
          compMax: null,
          compCurrency: null,
        },
        extraction: "ai",
        needsReview: false,
        ats: null,
      };
      const draft = encodeDraft(posting);

      const result = await addJob(s, user.id, { draft }, deps({}));

      expect(result).toEqual({ kind: "invalid", fieldErrors: {}, message: "Enter a location." });
      expect(await s.opportunity.listBoard()).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe("addJob and packs", () => {
  it("extracts with the active pack's extractPosting addendum", async () => {
    const { db, close } = await makeTestDb();
    try {
      const raw = structuredClone(validMinimal) as typeof validMinimal;
      raw.prompts.extractPosting = "Prefer remote.";
      const parsed = parsePack(raw);
      if (!parsed.ok) throw new Error("fixture invalid");
      withRegistry([parsed.pack]);
      const user = await createTestUser(db, "addendum@example.com");
      const s = scoped(db, user.id);
      await s.profile.setPack("valid-minimal", 1);
      const driver = createFakeDriver();
      const result = await addJob(
        s,
        user.id,
        { postingText: "Company: Northwind Traders\nRole: Designer" },
        deps({ ai: driver }),
      );
      expect(result.kind).toBe("added");
      expect(driver.calls[0].instructions.endsWith("\n\nPrefer remote.")).toBe(true);
    } finally {
      resetRegistry();
      await close();
    }
  });
});

describe("addJob with the credit meter", () => {
  const meter = dbMeter({ globalCap: () => 100_000 });
  const TEXT = "Company: Northwind Traders\nRole: Product Designer\n\nAbout the job";

  it("spends one credit on extraction and keeps the charge for an incomplete answer", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "m1@example.com");
      const s = scoped(db, user.id);
      await seedCreditsFor(db, user.id, { allowance: 2, now: NOW });
      const done = await addJob(s, user.id, { postingText: TEXT }, deps({ ai: createFakeDriver(), meter }));
      expect(done).toMatchObject({ kind: "added", aiRefusal: null });
      expect((await s.creditAccount.get())?.allowance).toBe(1);
      // No company in the text: the model answered, so the credit stays spent.
      const partial = await addJob(s, user.id, { postingText: "Role: Designer\n\nAbout" }, deps({ ai: createFakeDriver(), meter }));
      expect(partial.kind).toBe("needs_details");
      expect((await s.creditAccount.get())?.allowance).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("still adds the job by hand at zero credits, without calling the model", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "m2@example.com");
      const s = scoped(db, user.id);
      await seedCreditsFor(db, user.id, { now: NOW });
      const ai = createFakeDriver();
      const spy = vi.spyOn(ai, "generate");
      const asked = await addJob(s, user.id, { postingText: TEXT }, deps({ ai, meter }));
      // The text names the company and role but the model is not asked: company and role are typed.
      expect(asked.kind).toBe("needs_details");
      if (asked.kind !== "needs_details") throw new Error("expected needs_details");
      expect(asked.draft.aiRefusal).toBe("no_credits");
      expect(asked.reason).toBe("ai_off");
      const added = await addJob(
        s,
        user.id,
        { postingText: TEXT, companyName: "Northwind Traders", roleTitle: "Product Designer" },
        deps({ ai, meter }),
      );
      expect(added).toMatchObject({ kind: "added", aiRefusal: "no_credits" });
      expect(spy).not.toHaveBeenCalled();
      expect(await s.creditLedger.listAll()).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("refunds the credit when the driver fails", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "m3@example.com");
      const s = scoped(db, user.id);
      await seedCreditsFor(db, user.id, { allowance: 1, now: NOW });
      const failing: AiDriver = {
        name: "fake",
        modelId: "failing",
        generate: async () => ({ ok: false, code: "ai_error", message: "down" }),
        writeMarkdown: async () => ({ ok: false, code: "ai_error", message: "down" }),
      };
      const r = await addJob(s, user.id, { postingText: TEXT, companyName: "Northwind Traders", roleTitle: "Product Designer" }, deps({ ai: failing, meter }));
      expect(r.kind).toBe("added");
      expect((await s.creditAccount.get())?.allowance).toBe(1);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("addJob through an alias", () => {
  it("addJob with a typed company that is an alias attaches to the merged company and warns about the active duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "alias-intake@example.com");
      const s = scoped(db, user.id);
      const first = await addJob(s, user.id, { companyName: "Northwind", roleTitle: "Product Designer" }, deps({}));
      if (first.kind !== "added") throw new Error("expected added");
      const nw = (await s.company.list())[0];
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "merge" });
      const dup = await addJob(s, user.id, { companyName: "Northwind Labs", roleTitle: "Product Designer" }, deps({}));
      expect(dup.kind).toBe("duplicate");
      const other = await addJob(s, user.id, { companyName: "Northwind Labs", roleTitle: "Researcher" }, deps({}));
      if (other.kind !== "added") throw new Error("expected added");
      expect((await s.opportunity.getById(other.id))?.companyId).toBe(nw.id);
      expect(await s.company.list()).toHaveLength(1);
    } finally {
      await close();
    }
  });
});
