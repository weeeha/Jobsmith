import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createFixtureFetch } from "@/lib/feed/fixture-fetch";

const MANIFEST = "tests/fixtures/feed/manifest.json";
const GH_URL = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";

describe("createFixtureFetch", () => {
  it("answers an exact URL from its file", async () => {
    const result = await createFixtureFetch(MANIFEST)(GH_URL, { accept: "json" });
    if (!result.ok) throw new Error("expected ok");
    expect(result.data).toMatchObject({ status: 200, contentType: "json", etag: '"northwind-v1"' });
    expect(JSON.parse(result.data.body).jobs).toHaveLength(5);
  });

  it("fails every other URL with network_error and opens no socket", async () => {
    const connect = vi.spyOn(net, "connect");
    const create = vi.spyOn(net, "createConnection");
    const result = await createFixtureFetch(MANIFEST)("https://not-in-the-manifest.example/", { accept: "html" });
    expect(result).toMatchObject({ ok: false, code: "network_error" });
    await createFixtureFetch(MANIFEST)(GH_URL, { accept: "json" });
    expect(connect).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    connect.mockRestore();
    create.mockRestore();
  });

  it("honors status 404 as not_found", async () => {
    expect(await createFixtureFetch(MANIFEST)("https://boards-api.greenhouse.io/v1/boards/ghost/jobs", { accept: "json" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("returns 304 when the request's etag equals the manifest etag, and the body otherwise", async () => {
    const fetch = createFixtureFetch(MANIFEST);
    const same = await fetch(GH_URL, { accept: "json", conditional: { etag: '"northwind-v1"', lastModified: null } });
    expect(same.ok && same.data.status).toBe(304);
    expect(same.ok && same.data.body).toBe("");
    const other = await fetch(GH_URL, { accept: "json", conditional: { etag: '"stale"', lastModified: null } });
    expect(other.ok && other.data.status).toBe(200);
  });

  it("returns rate_limited with retryAfterSeconds from the manifest", async () => {
    expect(await createFixtureFetch(MANIFEST)("https://boards-api.greenhouse.io/v1/boards/slowdown/jobs", { accept: "json" })).toMatchObject({
      ok: false,
      code: "rate_limited",
      retryAfterSeconds: 7200,
    });
  });

  it("looks an Ashby POST up under '<url>#<org>'", async () => {
    const url = "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobBoardWithTeams";
    const body = JSON.stringify({ variables: { organizationHostedJobsPageName: "northwind" } });
    const hit = await createFixtureFetch(MANIFEST)(url, { accept: "json", method: "POST", body });
    expect(hit.ok).toBe(true);
    const miss = await createFixtureFetch(MANIFEST)(url, { accept: "json", method: "POST", body: JSON.stringify({ variables: { organizationHostedJobsPageName: "other" } }) });
    expect(miss).toMatchObject({ ok: false, code: "network_error" });
  });

  it("answers accept text and html entries, and refuses a mismatched accept", async () => {
    const fetch = createFixtureFetch(MANIFEST);
    expect((await fetch("https://scripted.example/robots.txt", { accept: "text" })).ok).toBe(true);
    expect((await fetch("https://scripted.example/careers", { accept: "html" })).ok).toBe(true);
    expect(await fetch("https://scripted.example/careers", { accept: "json" })).toMatchObject({ ok: false, code: "unsupported_type" });
  });

  it("answers an xml entry", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feed-fixture-"));
    fs.writeFileSync(path.join(dir, "feed.xml"), "<rss></rss>");
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ "https://x.test/feed": { file: "feed.xml", contentType: "xml" } }));
    const result = await createFixtureFetch(path.join(dir, "manifest.json"))("https://x.test/feed", { accept: "xml" });
    expect(result.ok && result.data.body).toBe("<rss></rss>");
  });

  it("throws a clear error for a manifest entry whose file is missing", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feed-fixture-"));
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ "https://x.test/a": { file: "gone.json", contentType: "json" } }));
    await expect(createFixtureFetch(path.join(dir, "manifest.json"))("https://x.test/a", { accept: "json" })).rejects.toThrow(/missing file: gone\.json/);
  });
});
