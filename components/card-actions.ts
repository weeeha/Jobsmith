// A card's action row, shown on hover and on keyboard focus inside the card
// (the look-and-feel draft v10). Needs a `group/card` ancestor (the Card
// primitive has one). At rest the row is invisible and takes no pointer,
// but it keeps its space, so the card never moves, and its buttons stay in
// the tab order, so Tab reveals them. On a touch screen (no hover) the row
// is hidden and the card shows a More menu instead.
// unslop-waive STA-12 · on a touch screen the row takes no space · the More
// menu in its place holds every one of the row's actions
export const CARD_ACTIONS_CLASS =
  "pointer-events-none opacity-0 transition-opacity duration-fast ease-standard group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 pointer-coarse:hidden";

// A single action on a card (Track): the same reveal, but on touch it simply
// stays visible, since a More menu would hold this one item.
export const CARD_ACTION_CLASS =
  "pointer-events-none opacity-0 transition-opacity duration-fast ease-standard group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100";
