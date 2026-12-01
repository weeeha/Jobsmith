import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import type { BridgeDeps } from "@/lib/bridge/handlers";
import { handleListDocuments, handleGetDocument } from "@/lib/bridge/handlers";
import { createApiToken, revokeApiToken } from "@/lib/auth/api-token";
import { defaultStages } from "@/lib/pipeline/rules";
import { RATE_LIMIT_PER_MINUTE, type WireDocumentIndex } from "@/lib/bridge/wire";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { requestRefresh } from "@/lib/research/refresh";
import { productDesignVocab } from "../helpers/packs";

const BASE = "http://test.local";
const T0 = new Date("2026-11-01T00:00:00Z");

function testDeps(db: Db, overrides: Partial<BridgeDeps> = {}): BridgeDeps {
  let counter = 0;
  return { db, now: () => new Date(), revalidate: () => {}, requestId: () => `req-${++counter}`, ...overrides };
}

async function seed(db: Db, email: string, slug = "acme-designer") {
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const company = await s.company.insert({ name: "Acme Robotics", nameKey: `acme-${slug}-${email}` });
  const opportunity = await s.opportunity.insert({ companyId: company.id, slug, roleTitle: "Product Designer" });
  const drafts = defaultStages(productDesignVocab());
  const stages = await s.stage.insertMany(
    drafts.map((d, i) => ({ opportunityId: opportunity.id, kind: d.kind, label: d.label, position: i })),
  );
  await s.opportunity.update(opportunity.id, { currentStageId: stages[0]!.id });
  const created = await createApiToken(s, "Test");
  if (!created.ok) throw new Error("token setup failed");
  const push = (
    key: string,
    kind: string,
    scope: "opportunity" | "company",
    body: string,
    opts: { title?: string; stage?: string } = {},
  ) =>
    upsertArtifacts(
      s,
      opportunity.id,
      [{ key, kind, title: opts.title ?? key, scope, stage: opts.stage ? { ref: opts.stage } : null, bodyMd: body }],
      { origin: "pushed", now: T0 },
    );
  return { user, s, company, opportunity, stages, token: created.data.token, push };
}

const auth = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
const listReq = (token: string, slug = "acme-designer") => new Request(`${BASE}/api/bridge/opportunities/${slug}/artifacts`, auth(token));
const docReq = (token: string, key: string, query = "", slug = "acme-designer") =>
  new Request(`${BASE}/api/bridge/opportunities/${slug}/artifacts/${key}${query}`, auth(token));

describe("GET artifacts (the index)", () => {
  it("needs a bearer token: 401 with none, with a revoked token, and with only a session cookie", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, s } = await seed(db, "docs-auth@example.com");
      const deps = testDeps(db);
      const none = await handleListDocuments(deps, new Request(`${BASE}/x`), "acme-designer");
      expect(none.status).toBe(401);
      const cookie = await handleListDocuments(deps, new Request(`${BASE}/x`, { headers: { cookie: "better-auth.session_token=abc" } }), "acme-designer");
      expect(cookie.status).toBe(401);
      const tokens = await s.apiToken.list();
      await revokeApiToken(s, tokens[0]!.id);
      const revoked = await handleListDocuments(deps, listReq(token), "acme-designer");
      expect(revoked.status).toBe(401);
    } finally {
      await close();
    }
  });

  it("lists the job's documents then the company's, latest versions, with a null or set refresh_request", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, s, push, opportunity } = await seed(db, "docs-index@example.com");
      await push("cv", "cv", "opportunity", "# CV v1");
      await push("cv", "cv", "opportunity", "# CV v2");
      await push("brief", "research", "opportunity", "# Brief");
      await push("recon", "research", "company", "# Recon");
      await requestRefresh(s, { opportunityId: opportunity.id }, "brief", { note: "Look at funding" }, new Date("2026-11-02T09:00:00.000Z"));
      const response = await handleListDocuments(testDeps(db), listReq(token), "acme-designer");
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-request-id")).toBeTruthy();
      const body = (await response.json()) as WireDocumentIndex;
      expect(body.requestId).toBeTruthy();
      expect(body.documents.map((d) => [d.key, d.scope, d.version])).toEqual([
        ["brief", "opportunity", 1],
        ["cv", "opportunity", 2],
        ["recon", "company", 1],
      ]);
      expect(body.documents[0]).toMatchObject({ kind: "research", refresh_request: { requested_at: "2026-11-02T09:00:00.000Z", note: "Look at funding" } });
      expect(body.documents[1]!.refresh_request).toBeNull();
      expect(typeof body.documents[1]!.updated_at).toBe("string");
    } finally {
      await close();
    }
  });

  it("an invalid slug shape or another user's slug is 404", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seed(db, "docs-a@example.com");
      const b = await seed(db, "docs-b@example.com", "other-job");
      const deps = testDeps(db);
      expect((await handleListDocuments(deps, listReq(a.token, "bad%2Fslug"), "bad/slug")).status).toBe(404);
      expect((await handleListDocuments(deps, listReq(a.token, "other-job"), "other-job")).status).toBe(404);
      expect((await handleListDocuments(deps, listReq(b.token, "other-job"), "other-job")).status).toBe(200);
    } finally {
      await close();
    }
  });

  it("the shared rate limit counts these calls (the 121st in a window is 429)", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token } = await seed(db, "docs-rate@example.com");
      const fixed = new Date("2026-10-01T10:00:05.000Z");
      const deps = testDeps(db, { now: () => fixed });
      for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i++) {
        expect((await handleListDocuments(deps, listReq(token), "acme-designer")).status).toBe(200);
      }
      expect((await handleListDocuments(deps, listReq(token), "acme-designer")).status).toBe(429);
      expect((await handleGetDocument(deps, docReq(token, "cv"), "acme-designer", "cv")).status).toBe(429);
    } finally {
      await close();
    }
  });

  it("never carries a person's email", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, s, company, push } = await seed(db, "docs-mail@example.com");
      await s.person.insert({ companyId: company.id, name: "Priya Raman", email: "priya@example-mail.test" });
      await push("recon", "research", "company", "# Recon");
      const index = await (await handleListDocuments(testDeps(db), listReq(token), "acme-designer")).text();
      const file = await (await handleGetDocument(testDeps(db), docReq(token, "recon"), "acme-designer", "recon")).text();
      expect(index + file).not.toContain("priya@example-mail.test");
    } finally {
      await close();
    }
  });
});

describe("GET artifacts/<key> (one document)", () => {
  it("returns text/markdown with document/v1 frontmatter then the body, stage included", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, stages, push } = await seed(db, "doc-file@example.com");
      await push("brief", "research", "opportunity", "# Brief\n\nHello.", { title: "The Brief", stage: stages[0]!.label });
      const response = await handleGetDocument(testDeps(db), docReq(token, "brief"), "acme-designer", "brief");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-request-id")).toBeTruthy();
      const text = await response.text();
      expect(text).toMatch(
        new RegExp(
          `^---\\njobsmith: document/v1\\nkey: "brief"\\nkind: research\\nscope: opportunity\\ntitle: "The Brief"\\nstage: ${JSON.stringify(stages[0]!.label).replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\nversion: 1\\nupdated: \\S+\\n---\\n\\n# Brief\\n\\nHello\\.`,
        ),
      );
    } finally {
      await close();
    }
  });

  it("without scope the job's own document wins and the company's is the fallback; scope=company forces the company's", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, push } = await seed(db, "doc-scope@example.com");
      await push("recon", "research", "opportunity", "JOB BODY");
      await push("recon", "research", "company", "COMPANY BODY");
      await push("only-company", "research", "company", "FALLBACK BODY");
      const deps = testDeps(db);
      expect(await (await handleGetDocument(deps, docReq(token, "recon"), "acme-designer", "recon")).text()).toContain("JOB BODY");
      expect(await (await handleGetDocument(deps, docReq(token, "recon", "?scope=company"), "acme-designer", "recon")).text()).toContain("COMPANY BODY");
      expect(await (await handleGetDocument(deps, docReq(token, "recon", "?scope=opportunity"), "acme-designer", "recon")).text()).toContain("JOB BODY");
      const fallback = await (await handleGetDocument(deps, docReq(token, "only-company"), "acme-designer", "only-company")).text();
      expect(fallback).toContain("scope: company");
      expect(fallback).toContain("FALLBACK BODY");
    } finally {
      await close();
    }
  });

  it("version=2 returns that version; an unknown version or key is 404 and names the key", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, push } = await seed(db, "doc-version@example.com");
      await push("recon", "research", "opportunity", "ONE");
      await push("recon", "research", "opportunity", "TWO");
      await push("recon", "research", "opportunity", "THREE");
      const deps = testDeps(db);
      const v2 = await (await handleGetDocument(deps, docReq(token, "recon", "?version=2"), "acme-designer", "recon")).text();
      expect(v2).toContain("version: 2");
      expect(v2).toContain("TWO");
      const latest = await (await handleGetDocument(deps, docReq(token, "recon"), "acme-designer", "recon")).text();
      expect(latest).toContain("version: 3");
      expect((await handleGetDocument(deps, docReq(token, "recon", "?version=9"), "acme-designer", "recon")).status).toBe(404);
      const unknown = await handleGetDocument(deps, docReq(token, "nope"), "acme-designer", "nope");
      expect(unknown.status).toBe(404);
      const body = await unknown.json();
      expect(body.error.code).toBe("not_found");
      expect(body.error.message).toBe("No document with the key nope on this job.");
    } finally {
      await close();
    }
  });

  it("scope=team or version=0 or version=abc is 400 invalid_query", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, push } = await seed(db, "doc-query@example.com");
      await push("recon", "research", "opportunity", "ONE");
      const deps = testDeps(db);
      for (const q of ["?scope=team", "?version=0", "?version=abc", "?version=1.5"]) {
        const response = await handleGetDocument(deps, docReq(token, "recon", q), "acme-designer", "recon");
        expect(response.status, q).toBe(400);
        expect((await response.json()).error.code).toBe("invalid_query");
      }
    } finally {
      await close();
    }
  });

  it("an invalid slug, a key with a slash and another user's slug are 404", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seed(db, "doc-404-a@example.com");
      const b = await seed(db, "doc-404-b@example.com", "other-job");
      await a.push("recon", "research", "opportunity", "A BODY");
      const deps = testDeps(db);
      expect((await handleGetDocument(deps, docReq(a.token, "recon"), "bad/slug", "recon")).status).toBe(404);
      expect((await handleGetDocument(deps, docReq(a.token, "a%2Fb"), "acme-designer", "a/b")).status).toBe(404);
      // user B's token on user A's slug sees nothing of A's document
      const cross = await handleGetDocument(deps, docReq(b.token, "recon"), "acme-designer", "recon");
      expect(cross.status).toBe(404);
      expect(await cross.text()).not.toContain("A BODY");
    } finally {
      await close();
    }
  });

  it("a title with a double quote is written JSON-quoted", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { token, push } = await seed(db, "doc-quote@example.com");
      await push("recon", "research", "opportunity", "Body", { title: 'The "big" brief' });
      const text = await (await handleGetDocument(testDeps(db), docReq(token, "recon"), "acme-designer", "recon")).text();
      expect(text).toContain('title: "The \\"big\\" brief"\n');
    } finally {
      await close();
    }
  });
});
