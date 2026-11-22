# Decisions and postponed: core-stack

## Decisions

- M29 Task 45: `EXPORT_VERSION` is not bumped in this task. Milestone 25 Task 13 bumps it once for the whole cycle, and the new `profile.searchStartedOn` field is additive.
- M29 Task 45: the funnel row types are exported from the scoped loader files, next to the queries that return them.
- M29 Task 45: a non-numeric `version` in a `document_sent` event's meta drops that event from `listSentDocumentKinds` (guarded cast) instead of failing the query.
- M29 Task 46: `makeConversion` and `MIN_PERCENT_DENOMINATOR` live in `lib/funnel/types.ts` so cohort and reach share them without a cycle.
- M29 Task 46: `ReachRow.share` is rounded to a whole percent.
- M29 Task 46: fixture events sit at noon UTC; `created_at` is a database default, so `jobStart` (earliest `entered_at`) is what dates a seeded job.
- M29 Task 47: `median`, `wholeDays`, `MIN_MEDIAN_VALUES` and the shared 'Too few to tell' text live in `lib/funnel/median.ts`; `durations.ts` re-exports the first three so the plan's import paths still work.
- M29 Task 47: the 30-day no-response check uses the Applied entry date when a job has no event at all.
- M29 Task 48: week bar labels read as the Monday date ("31 Aug"), month labels as "Sep 2026"; `Bar.share` is a whole percent of the largest bar.
- M29 Task 48: a closed job whose closing stage row is gone is counted at the stage kind of how far it got.
- M29 Task 48: `REACH_LABELS` is exported from `reach.ts` so company rows share the stage names.
- M29 Task 49: `loadFunnel` takes the raw `?window=` value and resolves it itself, as the task text says (the README contract shows a `FunnelWindow`, which a resolved value also satisfies).
- M29 Task 49: `FunnelReport.debriefs` is typed `null` until Task 52 widens it to `DebriefStats | null`.
- M29 Task 49: the seed check lives in `funnel-report-seed.test.ts`, because `funnel-seed.test.ts` already holds Task 46's fixture check.

## Postponed
