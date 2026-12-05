import { isPlaceKey } from "@/lib/geo/places";
import { WORK_MODES, type WorkMode } from "@/lib/pipeline/values";

// The Feed page's choices, all in the URL so a view can be bookmarked (spec 5.6). `mode` and
// `cursor` go beyond the spec's list (decision D19).
export const FEED_VIEWS = ["review", "saved", "dismissed", "expired"] as const;
export const FEED_GROUPS = ["company", "source"] as const;
export const FEED_MINS = ["any", "40", "threshold"] as const;
export const FEED_LAYOUTS = ["list", "map"] as const;
export type FeedView = (typeof FEED_VIEWS)[number];
export type FeedGrouping = (typeof FEED_GROUPS)[number];
export type FeedMin = (typeof FEED_MINS)[number];
export type FeedLayout = (typeof FEED_LAYOUTS)[number];

export type FeedQuery = {
  view: FeedView;
  group: FeedGrouping;
  sources: string[];
  min: FeedMin;
  misses: "hide" | "show";
  modes: WorkMode[];
  q: string;
  item: string | null;
  cursor: number;
  /** List, or the map beside the list. */
  layout: FeedLayout;
  /** A pin or tray chosen on the map (a city key, "remote" or "elsewhere"); map layout only. */
  place: string | null;
};

export const DEFAULT_FEED_QUERY: FeedQuery = {
  view: "review",
  group: "company",
  sources: [],
  min: "any",
  misses: "hide",
  modes: [],
  q: "",
  item: null,
  cursor: 0,
  layout: "list",
  place: null,
};

export const QUERY_MAX_CHARS = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Params = Record<string, string | string[] | undefined>;

const many = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const one = (value: string | string[] | undefined): string | undefined => many(value)[0];
const oneOf = <T extends string>(list: readonly T[], value: string | undefined, fallback: T): T =>
  value !== undefined && (list as readonly string[]).includes(value) ? (value as T) : fallback;

// Every field falls back on its own.
export function parseFeedQuery(params: Params): FeedQuery {
  const cursorRaw = one(params.cursor);
  const cursor = cursorRaw !== undefined && /^\d{1,7}$/.test(cursorRaw) ? Number(cursorRaw) : 0;
  const item = one(params.item);
  const layout = oneOf(FEED_LAYOUTS, one(params.layout), "list");
  const place = one(params.place);
  return {
    view: oneOf(FEED_VIEWS, one(params.view), "review"),
    group: oneOf(FEED_GROUPS, one(params.group), "company"),
    sources: [...new Set(many(params.source).filter((id) => UUID.test(id)))],
    min: oneOf(FEED_MINS, one(params.min), "any"),
    // The form sends "show" first and "hide" after it when the box is ticked: the last value wins.
    misses: many(params.misses).at(-1) === "show" ? "show" : "hide",
    modes: [...new Set(many(params.mode).filter((m): m is WorkMode => (WORK_MODES as readonly string[]).includes(m)))],
    q: (one(params.q) ?? "").trim().slice(0, QUERY_MAX_CHARS),
    item: item !== undefined && UUID.test(item) ? item : null,
    cursor,
    layout,
    // A place only filters the map layout; in the list it would hide roles with no way to see why.
    place: layout === "map" && place !== undefined && isPlaceKey(place) ? place : null,
  };
}

// The link for a query, with only the choices that differ from the defaults.
export function feedHref(query: FeedQuery, overrides: Partial<FeedQuery> = {}): string {
  const q = { ...query, ...overrides };
  const params = new URLSearchParams();
  if (q.view !== "review") params.set("view", q.view);
  if (q.group !== "company") params.set("group", q.group);
  for (const id of q.sources) params.append("source", id);
  if (q.min !== "any") params.set("min", q.min);
  if (q.misses === "show") params.set("misses", "show");
  for (const mode of q.modes) params.append("mode", mode);
  if (q.q !== "") params.set("q", q.q);
  if (q.item) params.set("item", q.item);
  if (q.cursor > 0) params.set("cursor", String(q.cursor));
  if (q.layout !== "list") params.set("layout", q.layout);
  if (q.layout === "map" && q.place) params.set("place", q.place);
  const text = params.toString();
  return text === "" ? "/feed" : `/feed?${text}`;
}
