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
- M29 Task 50: the bar's number is printed beside the bar in foreground text on the track, not inside the bar, because white on `chart-1` is under 4.5:1.
- M29 Task 50: `WindowToggle` is three plain links (not a `ToggleGroup`), since each choice is a URL; it takes `searchEnabled` to disable "This search".
- M29 Task 50: `SearchStart` takes the action as a prop, so the component does not import a file Task 51 creates; the page passes `saveSearchStartedAction`.
- M29 Task 50: the table twin of a chart is a plain `TableView`; the phone two-line rows are used by the stand-alone tables (CV, closes, companies).
- M29 Task 50: added `tests/unit/funnel-tables.test.tsx` for the stage-days text, phone rows and the token check, and `conversionText` in `lib/funnel/format.ts`.
- M29 Task 51: `NAV_ITEMS` and `PHONE_TAB_IDS` are exported from `app-shell.tsx` so the nav test reads them directly.
- M29 Task 51: the action reports a bad date both as `message` and as `fieldErrors.searchStartedOn`, which the dialog shows in an alert.
- M29 Task 51: the Debriefs section is left out of the page with a comment until Task 52.
- M29 Task 53: the debrief-chromium, debrief-webkit and debrief-phone projects are added here (none existed), chained after prep-phone, with `testMatch` `/funnel\.spec\.ts$/`.
- M29 Task 53: the spec sets the search start to yesterday, not today, because a date ahead of the profile's time zone is refused.
- M29 Task 53: the 390 px spec makes its jobs at the engine's own size and then sets the viewport, since the board's digit and close shortcuts belong to the desktop columns.
- M29 Task 53: `components/funnel/tables.tsx` became a client module (column definitions hold functions; the page failed to render with "Functions cannot be passed directly to Client Components"), and the hidden table twin gets `overflow-visible` (axe scrollable-region-focusable). Both found by the e2e run.
- M29 Task 53: `tests/e2e/nav.spec.ts` now expects seven sidebar entries with Funnel after Board.

## Postponed
- M29 Task 51: the rendered page check is now done by `tests/e2e/funnel.spec.ts` (axe light and dark, 390 px) in Chromium.
- M29 Task 53: Step 4's preview deploy and the hand check in Chrome and Safari (not deployable here); the WebKit and iPhone projects of the funnel spec (Chromium only was run); the full `pnpm test:e2e`.
