import fs from "node:fs";
import path from "node:path";
import type { GuardedFetch, GuardResult } from "@/lib/intake/fetch-guard";

// A manifest entry (decision D12): which file answers a request, and how.
export type FixtureEntry = {
  file: string;
  contentType: "html" | "json" | "xml" | "text";
  status?: number;
  etag?: string;
  lastModified?: string;
  retryAfter?: number;
};

// FEED_FETCH=fixtures: a GuardedFetch that answers from a manifest of files and never opens a
// socket. It looks a request up by exact URL; an Ashby POST is looked up under
// `<url>#<organizationHostedJobsPageName>`. Any other URL is a network error.
export function createFixtureFetch(manifestPath: string): GuardedFetch {
  const manifestFile = path.resolve(process.cwd(), manifestPath);
  let manifest: Record<string, FixtureEntry> | null = null;

  const load = (): Record<string, FixtureEntry> => {
    manifest ??= JSON.parse(fs.readFileSync(manifestFile, "utf8")) as Record<string, FixtureEntry>;
    return manifest;
  };
  const read = (entry: FixtureEntry): string => {
    const file = path.resolve(path.dirname(manifestFile), entry.file);
    if (!fs.existsSync(file)) throw new Error(`fixture manifest entry points at a missing file: ${entry.file}`);
    return fs.readFileSync(file, "utf8");
  };

  return async (url, options): Promise<GuardResult> => {
    let key = url;
    if (options.method === "POST" && options.body) {
      try {
        const org = (JSON.parse(options.body) as { variables?: { organizationHostedJobsPageName?: string } }).variables
          ?.organizationHostedJobsPageName;
        if (org) key = `${url}#${org}`;
      } catch {
        // an unreadable body looks up the bare URL
      }
    }
    const entry = load()[key];
    if (!entry) return { ok: false, code: "network_error", message: "network_error" };

    const status = entry.status ?? 200;
    if (status === 404 || status === 410) return { ok: false, code: "not_found", message: "not_found" };
    if (status === 429 || status === 503) {
      const failure: GuardResult = { ok: false, code: "rate_limited", message: "rate_limited", status };
      if (entry.retryAfter !== undefined) failure.retryAfterSeconds = entry.retryAfter;
      return failure;
    }
    if (status >= 400) return { ok: false, code: "http_error", message: "http_error", status };
    if (entry.contentType !== options.accept) return { ok: false, code: "unsupported_type", message: "unsupported_type" };

    const base = {
      url,
      contentType: entry.contentType,
      redirects: 0,
      etag: entry.etag ?? null,
      lastModified: entry.lastModified ?? null,
      retryAfterSeconds: null,
    };
    const sent = options.conditional;
    if (sent && ((sent.etag && sent.etag === entry.etag) || (sent.lastModified && sent.lastModified === entry.lastModified))) {
      return { ok: true, data: { ...base, status: 304, body: "" } };
    }
    return { ok: true, data: { ...base, status, body: read(entry) } };
  };
}
