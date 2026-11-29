# Decisions and postponed: Milestone 23 Research refresh (branch build/research-m23)

## Decisions

- Task 32: the migration is `lib/db/migrations/0017_refresh_columns.sql` (the plan's path was right; drizzle numbered it). No event_kind_check applies to this migration.
- Task 32: the boundary test allowlists `lib/db/migrations/` as a whole (it holds the SQL and the drizzle snapshot JSON), `lib/db/schema/artifact.ts`, the two modules, and the three test files that must name the columns (the boundary test, `tests/integration/refresh-columns.test.ts`, `tests/integration/migrations.test.ts`). There is no schema test helper in this repo, so none is allowlisted. It also plants a mention to prove the check can fail.
- Task 32: tests were written after the schema edit in the same sitting, so the red run was not observed for the integration tests; the planted-mention case in the boundary test and the 501 character check cover the failing side.

## Postponed

- Nothing yet.
