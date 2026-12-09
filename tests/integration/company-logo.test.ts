import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { LOGO_MAX_BYTES, logoUrl, removeCompanyLogo, setCompanyLogo, sniffLogoType } from "@/lib/companies/logo";
import { handleLogoDelete, handleLogoUpload } from "@/lib/companies/logo-upload";
import { serveAsset } from "@/lib/audio/serve";
import { updateCompany } from "@/lib/companies/edit";
import { STORAGE_KEY_PATTERN, userPrefix } from "@/lib/storage/keys";
import { createMemoryStorage } from "@/lib/storage/memory";
import { expectFail, expectOk } from "../helpers/result";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const WEBP = Uint8Array.from([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), 1, 2]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

async function setup(email = "logo-a@example.com") {
  const { db, close } = await makeTestDb();
  closers.push(close);
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const job = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const companyId = (await s.company.list())[0].id;
  const objects = new Map<string, Uint8Array>();
  const deps = { storage: createMemoryStorage(objects) };
  return { db, s, user, job, companyId, objects, deps };
}

function uploadRequest(bytes: Uint8Array, name = "logo.png"): Request {
  const form = new FormData();
  form.set("file", new Blob([bytes as BlobPart]), name);
  return new Request("http://localhost/api/companies/x/logo", { method: "POST", body: form });
}

describe("sniffLogoType", () => {
  it("reads PNG, JPG and WebP from their first bytes and refuses SVG and text", () => {
    expect(sniffLogoType(PNG)).toBe("image/png");
    expect(sniffLogoType(JPG)).toBe("image/jpeg");
    expect(sniffLogoType(WEBP)).toBe("image/webp");
    expect(sniffLogoType(SVG)).toBeNull();
    expect(sniffLogoType(new TextEncoder().encode("hello"))).toBeNull();
    expect(sniffLogoType(new Uint8Array(0))).toBeNull();
  });
});

describe("company logo", () => {
  it("stores an upload under the user's logo prefix and links it from the company", async () => {
    const ctx = await setup();
    const { assetId } = expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: PNG }));
    const company = await ctx.s.company.getById(ctx.companyId);
    expect(company?.logoAssetId).toBe(assetId);
    const asset = await ctx.s.asset.getById(assetId);
    expect(asset?.kind).toBe("logo");
    expect(asset?.contentType).toBe("image/png");
    expect(asset?.storageKey.startsWith(`${userPrefix(ctx.user.id)}logo/`)).toBe(true);
    expect(STORAGE_KEY_PATTERN.test(asset!.storageKey)).toBe(true);
    expect([...ctx.objects.keys()]).toEqual([asset!.storageKey]);
    expect(logoUrl(assetId)).toBe(`/api/assets/${assetId}`);
  });

  it("replacing a logo removes the old asset and its object", async () => {
    const ctx = await setup();
    const first = expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: PNG })).assetId;
    const second = expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: JPG })).assetId;
    expect(await ctx.s.asset.getById(first)).toBeNull();
    expect((await ctx.s.company.getById(ctx.companyId))?.logoAssetId).toBe(second);
    expect(ctx.objects.size).toBe(1);
  });

  it("refuses SVG, empty and oversized files without storing anything", async () => {
    const ctx = await setup();
    expectFail(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: SVG }), "invalid");
    expectFail(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: new Uint8Array(0) }), "invalid");
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(PNG);
    expectFail(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: big }), "too_large");
    expect(ctx.objects.size).toBe(0);
    expect((await ctx.s.company.getById(ctx.companyId))?.logoAssetId).toBeNull();
  });

  it("removing a logo clears the link and deletes the asset and object", async () => {
    const ctx = await setup();
    const { assetId } = expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: WEBP }));
    expectOk(await removeCompanyLogo(ctx.s, ctx.deps, ctx.companyId));
    expect((await ctx.s.company.getById(ctx.companyId))?.logoAssetId).toBeNull();
    expect(await ctx.s.asset.getById(assetId)).toBeNull();
    expect(ctx.objects.size).toBe(0);
  });

  it("another user cannot set, remove or load a company's logo", async () => {
    const ctx = await setup();
    const other = await createTestUser(ctx.db, "logo-b@example.com");
    const os = scoped(ctx.db, other.id);
    expectFail(await setCompanyLogo(os, ctx.deps, { companyId: ctx.companyId, bytes: PNG }), "not_found");
    const { assetId } = expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: PNG }));
    expectFail(await removeCompanyLogo(os, ctx.deps, ctx.companyId), "not_found");
    expect((await serveAsset(os, ctx.deps.storage, assetId, null)).status).toBe(404);
    const own = await serveAsset(ctx.s, ctx.deps.storage, assetId, null);
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")).toBe("image/png");
    expect(own.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("logo upload route", () => {
  it("accepts a PNG form upload and answers 201", async () => {
    const ctx = await setup();
    const res = await handleLogoUpload(ctx.s, ctx.deps, ctx.companyId, uploadRequest(PNG));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { assetId: string };
    expect((await ctx.s.company.getById(ctx.companyId))?.logoAssetId).toBe(body.assetId);
  });

  it("answers 400 for an SVG renamed to .png, 404 for a bad id, 413 for a large declared body", async () => {
    const ctx = await setup();
    expect((await handleLogoUpload(ctx.s, ctx.deps, ctx.companyId, uploadRequest(SVG, "logo.png"))).status).toBe(400);
    expect((await handleLogoUpload(ctx.s, ctx.deps, "not-a-uuid", uploadRequest(PNG))).status).toBe(404);
    const huge = new Request("http://localhost/x", { method: "POST", body: "x", headers: { "content-length": String(LOGO_MAX_BYTES * 3) } });
    expect((await handleLogoUpload(ctx.s, ctx.deps, ctx.companyId, huge)).status).toBe(413);
    expect(ctx.objects.size).toBe(0);
  });

  it("DELETE answers 204 and clears the logo", async () => {
    const ctx = await setup();
    expectOk(await setCompanyLogo(ctx.s, ctx.deps, { companyId: ctx.companyId, bytes: PNG }));
    expect((await handleLogoDelete(ctx.s, ctx.deps, ctx.companyId)).status).toBe(204);
    expect((await ctx.s.company.getById(ctx.companyId))?.logoAssetId).toBeNull();
  });
});

describe("company summary", () => {
  it("saves, clears and refuses a summary over 160 characters", async () => {
    const ctx = await setup();
    expectOk(await updateCompany(ctx.s, ctx.companyId, { summary: "  Builds planning tools for research teams.  " }));
    expect((await ctx.s.company.getById(ctx.companyId))?.summary).toBe("Builds planning tools for research teams.");
    expectFail(await updateCompany(ctx.s, ctx.companyId, { summary: "x".repeat(161) }), "invalid");
    expectOk(await updateCompany(ctx.s, ctx.companyId, { summary: null }));
    expect((await ctx.s.company.getById(ctx.companyId))?.summary).toBeNull();
  });

  it("the database refuses a summary over 160 characters written past the schema", async () => {
    const ctx = await setup();
    await expect(ctx.s.company.update(ctx.companyId, { summary: "x".repeat(161) })).rejects.toThrow();
  });
});
