// One rail button or link: 44px square, muted at rest, the rail's own hover
// and current fills. The rail is dark in both themes, so every colour here is
// a rail role, never a flipping text or surface role. The focus ring is the
// rail's foreground: the shared ring colour is too dark to see on the rail.
export const RAIL_ITEM_CLASS =
  "flex size-11 items-center justify-center rounded-lg text-text-on-rail-muted transition-colors hover:bg-surface-rail-hover hover:text-text-on-rail aria-[current=page]:bg-surface-rail-active aria-[current=page]:text-text-on-rail aria-expanded:bg-surface-rail-active aria-expanded:text-text-on-rail focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-on-rail dark:hover:bg-surface-rail-hover";
