import type { Route } from "./routes";

/**
 * The pure parts of the link crawl (links.spec.ts): which addresses to open,
 * how many of each kind, and what counts as a broken page. Kept apart from
 * the browser so tests/unit/crawl.test.ts can prove each rule on its own.
 */

/** How many addresses of one shape the crawl opens: enough for all seven tabs of a job and every control of a report, without opening every job. */
export const PER_ROUTE_CAP = 8;

/** Pages nothing in the app links to, on purpose: the first-run page and the hosted owner's pages. */
export const UNLINKED_ON_PURPOSE = ["/welcome", "/admin", "/admin/users", "/admin/users/[id]"];

type Pathed = Pick<Route, "path">;

/** The route an address belongs to, such as `/jobs/[slug]` for `/jobs/acme-lead`, or null when no page answers it. */
export function routePattern(pathname: string, routes: Pathed[]): string | null {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (routes.some((route) => route.path === clean)) return clean;
  const parts = clean.split("/");
  for (const route of routes) {
    if (!route.path.includes("[")) continue;
    const want = route.path.split("/");
    if (want.length !== parts.length) continue;
    if (want.every((segment, i) => (segment.startsWith("[") && segment.endsWith("]") ? parts[i] !== "" : segment === parts[i]))) return route.path;
  }
  return null;
}

const NOT_A_PAGE = /^\/(api|_next)\//;
const A_FILE = /\.[a-z0-9]{2,12}$/i;
const AN_ACTION = /(sign-?out|log-?out|download|export)/i;

/** Links the crawl leaves alone: other sites, mail and phone links, route handlers, files, and anything that signs out or downloads. */
export function shouldSkip(url: URL, origin: string): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;
  if (url.origin !== origin) return true;
  if (NOT_A_PAGE.test(url.pathname) || A_FILE.test(url.pathname)) return true;
  return AN_ACTION.test(url.pathname + url.search);
}

/** One address as the crawl counts it: the path and its query, without the fragment. */
export function linkKey(url: URL): string {
  return url.pathname + url.search;
}

/**
 * The kind of address, for the cap: the route plus the names of its query
 * values. `/jobs/a?tab=prep` and `/jobs/a?tab=fit` are one shape, so the cap
 * lets every tab of the first job through before it stops opening more.
 */
export function addressShape(address: string, routes: Pathed[]): string {
  const url = new URL(address, "http://crawl.invalid");
  const names = [...new Set(url.searchParams.keys())].sort();
  const pattern = routePattern(url.pathname, routes) ?? url.pathname;
  return names.length === 0 ? pattern : `${pattern}?${names.join("&")}`;
}

/** What is left to open. An address enters once, and only while its shape is under the cap. */
export class Frontier {
  private readonly from = new Map<string, string>();
  private readonly counts = new Map<string, number>();
  private readonly queue: string[] = [];

  constructor(
    private readonly routes: Pathed[],
    private readonly cap = PER_ROUTE_CAP,
  ) {}

  /** True when the address was queued. */
  add(address: string, from: string): boolean {
    if (this.from.has(address)) return false;
    const shape = addressShape(address, this.routes);
    const count = this.counts.get(shape) ?? 0;
    if (count >= this.cap) return false;
    this.counts.set(shape, count + 1);
    this.from.set(address, from);
    this.queue.push(address);
    return true;
  }

  next(): { address: string; from: string } | undefined {
    const address = this.queue.shift();
    return address === undefined ? undefined : { address, from: this.from.get(address) ?? "" };
  }

  get size(): number {
    return this.from.size;
  }
}

export type Landing = { status: number; finalPath: string; text: string };

/** Why a page counts as broken, or null when it is fine. */
export function brokenReason(landing: Landing): string | null {
  if (landing.status >= 400) return `status ${landing.status}`;
  if (landing.finalPath === "/login" || landing.finalPath.startsWith("/login/")) return "bounced to sign-in";
  if (/this page could not be found/i.test(landing.text)) return "shows the missing-page text";
  if (/something went wrong\. try again|application error/i.test(landing.text)) return "shows the error page";
  return null;
}
