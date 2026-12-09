<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# UI conventions

- Row actions (on any list row, card or table row) show on hover or keyboard focus, not at rest: use `<RowActions>` from `components/row-actions.tsx` with `ROW_CLASS` on the row. Touch gets a More menu. In tables they sit in the last cell and keep its width.
- A company name always links to its profile (`CompanyLink`) and a role title to its job page. Whole-card targets use a stretched link with siblings above it; never nest links.
- Every card and list row is one click target that opens its item: its title link takes `STRETCHED_LINK_CLASS` (named "<role> at <company>" for a job), and a table row is a `ClickableRow` (`components/clickable-row.tsx`). Give a plain list row a hover state (`ROW_HOVER_CLASS`).
- Details and the list of screens left alone: `docs/design-system.md`, "Row actions and links". The e2e checks are `expectRowActionsAtRest` and `expectEmptyAreaOpens` in `tests/e2e/row-actions.ts`.
