# Decisions and postponed: Milestone 23 Research refresh (branch build/research-m23)

## Decisions

- Task 32: the migration is `lib/db/migrations/0017_refresh_columns.sql` (the plan's path was right; drizzle numbered it). No event_kind_check applies to this migration.
- Task 32: the boundary test allowlists `lib/db/migrations/` as a whole (it holds the SQL and the drizzle snapshot JSON), `lib/db/schema/artifact.ts`, the two modules, and the four test files that must name the columns (the boundary test, `tests/integration/refresh-columns.test.ts`, `tests/integration/research-refresh.test.ts` which asserts a blank note is stored as null, and `tests/integration/migrations.test.ts`). There is no schema test helper in this repo, so none is allowlisted. It also plants a mention to prove the check can fail.
- Task 32: tests were written after the schema edit in the same sitting, so the red run was not observed for the integration tests; the planted-mention case in the boundary test and the 501 character check cover the failing side.
- Task 33: `requestRefresh` and `cancelRefresh` take an `ArtifactScopeRef` (as the plan's signature says), not a job id plus scope. A job scope locks the opportunity row and a company scope only the company row; a missing or foreign row returns `not_found`. A company-wide document is therefore requested with the company id the caller already resolved from the job.
- Task 33: the 501 character check runs on the trimmed note before the transaction opens. A note of exactly 500 passes; whitespace-only stores null and `refreshRequestOf` reports it as an empty-string note (the type is `string`).
- Task 33: `ageDays` floors to whole days and never goes below 0; `ageText(1)` is "1 day old".
- Task 33: `listRefreshRequests` skips a request on a kind outside `REFRESH_KINDS`, so a stray column value on a cv never shows as a research request.
- Task 34: `loadContextDocument` (lib/bridge/context-load.ts) now calls `listRefreshRequests`, so the bridge route, the MCP tool and the MCP resource all carry the section; `buildContextDocument` was the only builder, so `ContextInput.refreshRequests` is required with no other caller to update. The section sits between Artifacts and Prep (the plan says "after Artifacts"); existing exact-match tests got the empty section in their shared tail.
- Task 35: the two handlers live in `lib/bridge/documents-handlers.ts` (handlers.ts is already split by concern since Milestone 30) and are re-exported from `handlers.ts` as the plan names them. The test stub `tests/helpers/bridge-fetch.ts` gained the two GET routes.
- Task 35: with `version` and no `scope`, the job's version is tried first and the company's is the fallback, the same as the unversioned rule. `scope=opportunity` is accepted as well as `scope=company` (the Contract's words); `version` must be a whole number of 1 or more.
- Task 35: the tests were written after the implementation in the same sitting, so no red run was observed for Task 35 (the 404 and 400 cases cover the failing side).
- Task 35: `pnpm build` fails on this branch before it reaches the new route: Turbopack reports "the chunking context does not support external modules (request: node:dns)" for `/(app)/page`. The cause is `lib/feed/messages.ts` importing the value `FETCH_FAILURES` from `lib/intake/fetch-guard.ts` (which imports `node:dns`) into a client bundle; this is Feed code, not touched here. The new route is recognised by `next typegen` (its `RouteContext` type resolves, typecheck passes).
- Task 36: a pulled document has one blank line between frontmatter and body; `collectPacket` removes that one newline for `jobsmith: document/v1` files only, so an untouched file reports `unchanged`. Other files keep the body exactly as before.
- Task 36: `--requested` after `--doc`: explicit keys are fetched first at the server's default scope; an open request for a key already written is skipped, with the note "Note: skipped the company's <key>" when it is the company's.
- Task 36: a failed fetch of one document prints the server message and exits 1 after the rest are written; a failed index fetch exits 1 after the context was written.

## Postponed

- Nothing yet.
