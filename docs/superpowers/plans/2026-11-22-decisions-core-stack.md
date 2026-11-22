# Decisions and postponed: core-stack

## Decisions

- M29 Task 45: `EXPORT_VERSION` is not bumped in this task. Milestone 25 Task 13 bumps it once for the whole cycle, and the new `profile.searchStartedOn` field is additive.
- M29 Task 45: the funnel row types are exported from the scoped loader files, next to the queries that return them.
- M29 Task 45: a non-numeric `version` in a `document_sent` event's meta drops that event from `listSentDocumentKinds` (guarded cast) instead of failing the query.

## Postponed
