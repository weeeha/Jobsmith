// One rail button or link: 44px square, muted at rest, the rail's own hover
// and current fills. The rail is dark in both themes, so every colour here is
// a rail role, never a flipping text or surface role. The focus ring is the
// rail's foreground: the shared ring colour is too dark to see on the rail.
// The current item keeps its fill on hover: its filled icon's cut-outs are
// drawn in that fill (components/shell/rail-icons.tsx).
export const RAIL_ITEM_CLASS =
  "flex size-11 items-center justify-center rounded-lg text-text-on-rail-muted transition duration-fast ease-standard active:translate-y-px motion-reduce:active:translate-y-0 hover:bg-surface-rail-hover hover:text-text-on-rail aria-[current=page]:bg-surface-rail-active aria-[current=page]:text-text-on-rail aria-[current=page]:hover:bg-surface-rail-active aria-expanded:bg-surface-rail-active aria-expanded:text-text-on-rail focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-on-rail dark:hover:bg-surface-rail-hover";
