// The fit card's polling rhythm, on its own so client components can read it
// without pulling in lib/fit/card.ts: that file imports the stored-fit zod
// schema, which would put zod in the Board's first load. Keep this file free
// of imports.

// A run that has sat in `pending` this long was lost with its function
// instance; the card then offers a retry instead of polling for ever.
export const FIT_PENDING_STALE_MS = 120_000;
export const FIT_POLL_MS = 3_000;
export const FIT_POLL_MAX = 40;
