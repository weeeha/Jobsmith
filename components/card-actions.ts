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

// The row, card or table row that owns a set of actions: the hover and focus
// target the classes above read (`group/card`), and the containing block a
// stretched title link fills (`relative`). Use it with <RowActions>
// (components/row-actions.tsx), which is how every list row shows actions.
export const ROW_CLASS = "group/card relative";

// Keeps a row's actions shown while one of their menus is open, so the
// trigger does not vanish under the menu when the pointer moves into it.
export const ROW_ACTIONS_OPEN_CLASS = "has-aria-expanded:pointer-events-auto has-aria-expanded:opacity-100";

// Every card and list row is one click target that opens its item (design
// rule, 2026-12-04). The row's one real link (its title) takes this class:
// its ::after fills the row (`ROW_CLASS` is the containing block), so a
// click anywhere on the row follows that link and the pointer is a hand all
// over it. Other links and the actions sit above it with `relative z-10`
// (CompanyLink and RowActions already do), so nothing is nested. Keyboard
// focus stays on the one link; name it "<role> at <company>" for a job. A
// rounded card adds its own radius to the ::after (`after:rounded-well`).
export const STRETCHED_LINK_CLASS = "after:absolute after:inset-0";

// A plain list row's hover state, for rows that had none: a soft fill that
// bleeds 8px past the text on both sides, so the text does not move.
export const ROW_HOVER_CLASS = "-mx-2 rounded-md px-2 transition-colors duration-fast ease-standard hover:bg-surface-hover";
