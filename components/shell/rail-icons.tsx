import * as React from "react";
import { Building2, ChartColumn, CircleUserRound, House, Kanban, Library, Rss, Settings, ShieldCheck, SlidersHorizontal } from "lucide-react";

/**
 * Rail icons in two forms: lucide's outline glyph for every item, and a
 * filled form of the same glyph for the current page, so the current item
 * differs by shape as well as by its fill. lucide ships outlines only, so
 * the filled forms below are drawn here from lucide's own path data (ISC):
 * the outer shape is filled with the current colour, and inner details
 * (a door, windows, a check mark) are cut out by stroking them in the
 * rail's active fill, which is the background the filled icon sits on.
 * Glyphs that are only lines (Board, Library, Preferences, Feed) get the
 * nearest solid reading: bars, books, knobs, a tile. Me is a solid disc with
 * the head and shoulders cut out.
 */

const SVG_PROPS = {
  viewBox: "0 0 24 24",
  width: 20,
  height: 20,
  fill: "currentColor",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  className: "size-5",
};

// Inner details drawn in the active rail fill, so they read as holes.
const CUT = "fill-none stroke-surface-rail-active";
const HOLE = "fill-surface-rail-active stroke-none";

const FILLED: Record<string, React.ReactNode> = {
  home: (
    <svg {...SVG_PROPS}>
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path className={CUT} d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    </svg>
  ),
  board: (
    <svg {...SVG_PROPS} stroke="none">
      <rect x="3" y="2" width="4" height="16" rx="1.5" />
      <rect x="10" y="2" width="4" height="10" rx="1.5" />
      <rect x="17" y="2" width="4" height="20" rx="1.5" />
    </svg>
  ),
  reports: (
    <svg {...SVG_PROPS}>
      <path fill="none" d="M3 3v16a2 2 0 0 0 2 2h16" />
      <rect stroke="none" x="6.5" y="12.5" width="3.5" height="5.5" rx="1" />
      <rect stroke="none" x="11.5" y="3.5" width="3.5" height="14.5" rx="1" />
      <rect stroke="none" x="16.5" y="7.5" width="3.5" height="10.5" rx="1" />
    </svg>
  ),
  companies: (
    <svg {...SVG_PROPS}>
      <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16z" />
      <path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2z" />
      <path d="M18 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2z" />
      <path className={CUT} d="M10 12h4" />
      <path className={CUT} d="M10 8h4" />
      <path className={CUT} d="M14 21v-3a2 2 0 0 0-4 0v3" />
    </svg>
  ),
  feed: (
    <svg {...SVG_PROPS}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path className={CUT} d="M7.5 11a5.5 5.5 0 0 1 5.5 5.5" />
      <path className={CUT} d="M7.5 6.5a10 10 0 0 1 10 10" />
      <circle className={HOLE} cx="8.5" cy="15.5" r="1.5" />
    </svg>
  ),
  library: (
    <svg {...SVG_PROPS} stroke="none">
      <rect x="2.5" y="3" width="3.5" height="18" rx="1" />
      <rect x="7" y="7" width="3.5" height="14" rx="1" />
      <rect x="11.5" y="5" width="3.5" height="16" rx="1" />
      <path d="M15.6 6.2a1 1 0 0 1 .7-1.2l1.4-.4a1 1 0 0 1 1.2.7l3.6 13.4a1 1 0 0 1-.7 1.2l-1.4.4a1 1 0 0 1-1.2-.7z" />
    </svg>
  ),
  me: (
    <svg {...SVG_PROPS}>
      <circle cx="12" cy="12" r="10" />
      <circle className={HOLE} cx="12" cy="10" r="3" />
      <path className={CUT} d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662" />
    </svg>
  ),
  preferences: (
    <svg {...SVG_PROPS} fill="none">
      <path d="M10 5H3" />
      <path d="M12 19H3" />
      <path d="M21 12h-9" />
      <path d="M21 19h-5" />
      <path d="M21 5h-7" />
      <path d="M8 12H3" />
      <circle cx="14" cy="5" r="2.5" fill="currentColor" stroke="none" />
      <circle cx="8" cy="12" r="2.5" fill="currentColor" stroke="none" />
      <circle cx="16" cy="19" r="2.5" fill="currentColor" stroke="none" />
    </svg>
  ),
  settings: (
    <svg {...SVG_PROPS}>
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle className={HOLE} cx="12" cy="12" r="3" />
    </svg>
  ),
  admin: (
    <svg {...SVG_PROPS}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path className={CUT} d="m9 12 2 2 4-4" />
    </svg>
  ),
};

const OUTLINE: Record<string, React.ReactNode> = {
  home: <House aria-hidden className="size-5" />,
  board: <Kanban aria-hidden className="size-5" />,
  reports: <ChartColumn aria-hidden className="size-5" />,
  companies: <Building2 aria-hidden className="size-5" />,
  feed: <Rss aria-hidden className="size-5" />,
  library: <Library aria-hidden className="size-5" />,
  me: <CircleUserRound aria-hidden className="size-5" />,
  preferences: <SlidersHorizontal aria-hidden className="size-5" />,
  settings: <Settings aria-hidden className="size-5" />,
  admin: <ShieldCheck aria-hidden className="size-5" />,
};

/** The outline glyph, used on the phone bar and for rail items that are not current. */
export function outlineIcon(id: string): React.ReactNode {
  return OUTLINE[id] ?? null;
}

/** The filled glyph, for the rail's current item only (its cut-outs assume the rail's active fill behind it). */
export function filledIcon(id: string): React.ReactNode {
  return FILLED[id] ?? OUTLINE[id] ?? null;
}
