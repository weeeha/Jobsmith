# Decisions and postponed: Milestone 23 Research refresh (branch build/research-m23)

## Decisions

- Task 32: the migration is `lib/db/migrations/0017_refresh_columns.sql` (the plan's path was right; drizzle numbered it). No event_kind_check applies to this migration.
- Task 32: the boundary test allowlists `lib/db/migrations/` as a whole (it holds the SQL and the drizzle snapshot JSON), `lib/db/schema/artifact.ts`, the two modules, and the four test files that must name the columns (the boundary test, `tests/integration/refresh-columns.test.ts`, `tests/integration/research-refresh.test.ts` which asserts a blank note is stored as null, and `tests/integration/migrations.test.ts`). There is no schema test helper in this repo, so none is allowlisted. It also plants a mention to prove the check can fail.
- Task 32: tests were written after the schema edit in the same sitting, so the red run was not observed for the integration tests; the planted-mention case in the boundary test and the 501 character check cover the failing side.
- Task 33: `requestRefresh` and `cancelRefresh` take an `ArtifactScopeRef` (as the plan's signature says), not a job id plus scope. A job scope locks the opportunity row and a company scope only the company row; a missing or foreign row returns `not_found`. A company-wide document is therefore requested with the company id the caller already resolved from the job.
- Task 33: the 501 character check runs on the trimmed note before the transaction opens. A note of exactly 500 passes; whitespace-only stores null and `refreshRequestOf` reports it as an empty-string note (the type is `string`).
- Task 33: `ageDays` floors to whole days and never goes below 0; `ageText(1)` is "1 day old".
- Task 33: `listRefreshRequests` skips a request on a kind outside `REFRESH_KINDS`, so a stray column value on a cv never shows as a research request.

## Postponed

- Nothing yet.
