import { type Result, ok, fail } from "@/lib/result";
import { htmlToMarkdown } from "@/lib/intake/html";
import { isLoginWalled, MAX_FIELD_CHARS, MAX_LINK_CHARS } from "@/lib/intake/values";
import { FEED_LIMITS, type ScanErrorCode } from "@/lib/feed/values";
import { emptyListing, urlExternalId, type ListingEntry, type ListingReader, type ReaderDeps } from "./types";
import { READER_HEADERS, guardFailure, dateOrNull } from "./shared";
import { childText, childrenNamed, parseXml, type XmlDoc, type XmlElement } from "./xml";
import { splitTitle } from "./rss-title";

type FeedShape = { kind: "rss" | "atom"; title: string | null; items: XmlElement[] };

// RSS 2.0 (rss > channel > item), RSS 1.0 (rdf:RDF > item) and Atom 1.0 (feed > entry).
function shapeOf(doc: XmlDoc): FeedShape | null {
  const root = doc.documentElement as XmlElement | null;
  if (!root) return null;
  const name = String(root.tagName).toLowerCase();
  if (name === "rss" || name === "rdf:rdf") {
    const [channel] = childrenNamed(root, "channel");
    const items = [...(channel ? childrenNamed(channel, "item") : []), ...childrenNamed(root, "item")];
    return { kind: "rss", title: channel ? childText(channel, "title") : null, items };
  }
  if (name === "feed") return { kind: "atom", title: childText(root, "title"), items: childrenNamed(root, "entry") };
  return null;
}

function atomLink(entry: XmlElement): string | null {
  const links = childrenNamed(entry, "link");
  const alternate = links.find((l) => {
    const rel = l.getAttribute("rel");
    return rel === null || rel === "" || rel === "alternate";
  });
  return alternate?.getAttribute("href")?.trim() || null;
}

function atomAuthor(entry: XmlElement): string | null {
  const [author] = childrenNamed(entry, "author");
  return author ? childText(author, "name") : null;
}

const isHttp = (value: string | null): value is string =>
  value !== null && value.length <= MAX_LINK_CHARS && URL.canParse(value) && /^https?:$/.test(new URL(value).protocol);

const cut = (text: string, max = MAX_FIELD_CHARS) => (text.length > max ? text.slice(0, max).trim() : text);

export function entriesFromFeed(shape: FeedShape, feedUrl: string): { entries: ListingEntry[]; skipped: number } {
  const host = URL.canParse(feedUrl) ? new URL(feedUrl).hostname : "feed";
  const entries: ListingEntry[] = [];
  let skipped = 0;
  for (const item of shape.items.slice(0, FEED_LIMITS.rssItems)) {
    const atom = shape.kind === "atom";
    const link = atom ? atomLink(item) : childText(item, "link");
    const title = childText(item, "title") ?? "";
    const author = atom ? atomAuthor(item) : childText(item, "dc:creator", "author");
    const split = splitTitle(title, { author, feedTitle: shape.title, host });
    if (!isHttp(link) || split.roleTitle === "") {
      skipped += 1;
      continue;
    }
    const id = atom ? childText(item, "id") : childText(item, "guid");
    const html = atom ? childText(item, "content", "summary") : childText(item, "content:encoded", "description");
    const posted = atom ? childText(item, "published", "updated") : childText(item, "pubdate", "dc:date");
    const location = childText(item, "location", "job:location");
    entries.push({
      externalId: id && id.length <= 200 ? id : urlExternalId(link),
      url: link,
      companyName: cut(split.companyName),
      roleTitle: cut(split.roleTitle),
      location: location ? cut(location) : null,
      workMode: split.workMode,
      compMin: null,
      compMax: null,
      compCurrency: null,
      postedAt: dateOrNull(posted),
      ...(html ? { bodyMd: htmlToMarkdown(html) } : {}),
    });
  }
  return { entries, skipped: skipped + Math.max(0, shape.items.length - FEED_LIMITS.rssItems) };
}

// Feeds roll items off with no signal, so a feed listing is never complete: nothing is counted
// missing, and age expiry (30 days) retires old items instead. Feeds skip robots (spec 5.2).
export const readRss: ListingReader = async (source, deps) => {
  if (!source.url) return fail("unreadable", "No feed link.");
  const response = await deps.fetch(source.url, {
    accept: "xml",
    headers: READER_HEADERS,
    signal: deps.signal,
    conditional: { etag: source.etag, lastModified: source.lastModified },
  });
  if (!response.ok) return guardFailure(response);
  const { data } = response;
  if (data.status === 304) {
    return ok(emptyListing({ complete: false, notModified: true, requests: 1, etag: data.etag, lastModified: data.lastModified }));
  }
  const doc = parseXml(data.body);
  const shape = doc.ok ? shapeOf(doc.data) : null;
  if (!shape) return fail("unreadable", "unreadable");
  const { entries, skipped } = entriesFromFeed(shape, source.url);
  return ok(emptyListing({ complete: false, entries, skipped, requests: 1, etag: data.etag, lastModified: data.lastModified }));
};

// One fetch tells a feed from any other link: it must parse as RSS or Atom and hold an item.
export async function validateFeedUrl(
  url: string,
  deps: Pick<ReaderDeps, "fetch" | "signal">,
): Promise<Result<{ title: string | null; items: number }, "not_a_feed" | "login_walled" | "invalid" | ScanErrorCode>> {
  if (!isHttp(url)) return fail("invalid", "invalid");
  if (isLoginWalled(new URL(url))) return fail("login_walled", "login_walled");
  const response = await deps.fetch(url, { accept: "xml", headers: READER_HEADERS, signal: deps.signal });
  if (!response.ok) return response.code === "unsupported_type" ? fail("not_a_feed", "not_a_feed") : fail(response.code, response.message);
  const doc = parseXml(response.data.body);
  const shape = doc.ok ? shapeOf(doc.data) : null;
  if (!shape || shape.items.length === 0) return fail("not_a_feed", "not_a_feed");
  return ok({ title: shape.title, items: shape.items.length });
}
