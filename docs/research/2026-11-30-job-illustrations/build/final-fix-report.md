# Final fix report (F1-F4, M1-M5)

Commits (oldest first):
- 5bed897 fix(illustrate): a redraw keeps the previous image, a failed run never clears it (F2 data side, M2, M5)
- b2333fe fix(illustrate): one scene per job across concurrent styles, cap decoded pixel size (M1, M3)
- 2b67035 fix(illustrate): open starts a missing drawing, last image stays, polling restarts per run (F1, F2 page side, F3, F4, M4)
- b1dcf34 test(illustrate): e2e for opening a job with no illustration row, tidy imports

Commit trailer uses Claude Sonnet 5.5 (the session's attribution reminder), not the Opus 5.5 line in context.md.

## F1 open starts a missing drawing
- New lib/illustrate/page-load.ts `loadJobIllustration(s, slug, opportunity, deps, schedule)`. No row for the shown style, job not closed: calls queueIllustration (which handles off and capped) and, when "queued", hands illustrateSafely to `schedule` (page passes `after`; Next docs: after() in server components is fine as long as no request APIs are read inside it, none are). Row re-read so the page renders pending. Second open gets "exists", so one run.
- Redraw enabled when status is null (components/job/job-illustration.tsx). redrawIllustrationAction with no row now queues the first drawing (was not_found); old test for "style with no row is not_found" replaced by "starts a drawing when the shown style has no row yet".
- Tests: tests/integration/job-illustration-load.test.ts (pending row on open + one scheduled run that settles done; open twice = one task and one illustrationRun row; closed, ai off, cap 0 leave no row and schedule nothing), job-actions "no row yet", e2e "an existing job with no illustration row starts drawing when it is opened".
- RED: `pnpm vitest run tests/integration/job-illustration-load.test.ts` -> "Cannot find package '@/lib/illustrate/page-load'", no tests. job-actions: `FAIL ... starts a drawing when the shown style has no row yet` received code not_found. GREEN: 5 and 26 passing.

## F2 failed redraw keeps the picture
- scoped reclaim no longer sets image or modelId null; settle with status failed writes only status, error, updatedAt; done settle unchanged. Character reclaim/settle untouched. Image route serves whenever row.image exists. Page sends imageVersion whenever row.image exists; component shows the image whenever imageVersion is set (Drawing note kept).
- Tests: illustration-scoped "a Redraw keeps the old image and a failed run never touches it", illustration-route "serves the stored image while a redraw is pending or after it failed", unit "keeps showing the last image while a redraw is pending", loader test "sends the last image while a redraw is pending". job-actions redraw test updated (it asserted image: null while pending).
- RED: scoped `TypeError: object null is not iterable` at pending.image; route `expected 404 to be 200`-style failure at pending.status; unit test failed against HEAD component. GREEN after fix.

## F3 polling restarts per run
- JobIllustrationData has `startedAt` (optional, ms). Polling effect and gave-up state keyed `style:status:startedAt`. POLL_LIMIT 24 -> 72 (6 minutes at 5 s).
- Tests: "restarts polling and clears the gave-up note when a new run takes over a pending row", polling test now 72 refreshes and a 6-minute stop. RED: run against `git show HEAD:components/job/job-illustration.tsx`: 4 failed (polling limit, restart, last image, Redraw enabled). GREEN: 22 passed.

## F4 the job page cannot 500 on illustration code
- loadJobIllustration wraps everything (including F1 queueing) in try/catch, logs through logIllustrationError (constructor name only) and returns undefined, which renders the text-only header. expireCharacterPhoto removed from the job page; still on the character page. NOTE: the "upload path" has no call to it today (photo.put sets a fresh createdAt), nothing changed there.
- Test: "an error in the loader gives the text-only header ... logs by name" (illustration.get mocked to throw TypeError("secret detail"); result undefined, log has TypeError, not the detail).

## M1 one scene per job
run.ts: before describeScene, re-reads anyScene; uses and stores it (setScene guarded by startedAt) so no model call. Test "uses a scene another style wrote while this run waited" RED: describe_scene calls expected 0 received 1.

## M2 style pick does not move updatedAt
New scoped `opportunity.setIllustrationStyle(id, style)` (no updatedAt); setIllustrationStyleAction uses it. Test in illustration-scoped. RED: `s.opportunity.setIllustrationStyle is not a function`.

## M3 sharp pixel limit
`MAX_INPUT_PIXELS = 50_000_000` in lib/illustrate/webp.ts, passed in toWebp and in the character photo decode (`sharp(photo, ...)` in character.ts). tests/unit/illustrate-webp.test.ts builds a PNG under 200 bytes declaring 10000x10000 and expects /pixel limit/ rejection. RED without the option: error was 'vipspng: libpng read error' (assertion failed); GREEN with it.

## M4 character page note
components/settings/character-panel.tsx: line under the buttons, "Job pictures already drawn are kept. You can redraw them from each job." (test in character-panel.test.tsx).

## M5 plan
Task 9 line "up to 8 MB" -> "up to 4 MB".

## Verification
- `pnpm test`: 159 files passed, 1 skipped; 1642 tests passed, 1 skipped (before the final e2e/lint edits; the files touched since, illustrate-run.test.ts, rerun: 16 passed).
- `pnpm typecheck`: clean. `pnpm lint`: no warnings or errors (removed two unused Scoped imports).
- E2E: printed and confirmed `DATABASE_URL=postgres://postgres:postgres@localhost:5432/jobsmith_illustrations_e2e`, PORT=3710, APP_URL=http://localhost:3710, DEMO_MODE=false. `pnpm test:e2e tests/e2e/job-illustration.spec.ts tests/e2e/character.spec.ts --project=chromium`: 13 passed (30.4 s; includes the first-run project dependency and the new test). The new e2e deletes the job's illustration rows with `pg` and asserts the URL contains jobsmith_illustrations_e2e first.

## Files changed
lib/db/scoped/illustration.ts, lib/db/scoped/opportunity.ts, lib/illustrate/{image-route,run,webp,character,page-load}.ts, app/(app)/jobs/[slug]/{page,actions}.tsx/ts, components/job/job-illustration.tsx, components/settings/character-panel.tsx, docs/superpowers/plans/2026-12-01-jobsmith-job-illustrations.md; tests: illustration-scoped, illustration-route, job-actions, illustrate-run, job-illustration-load (new), job-illustration (unit), illustrate-webp (new), character-panel, e2e/job-illustration.spec.ts.

## Concerns
- A failed redraw now leaves status failed with an old image shown and no note; there is no "redraw failed" message in the band (spec did not ask).
- The first open of a job under load schedules the run in after() of the page render, so very slow image runs are bounded by the page's maxDuration (60 s); the action pages that draw have their own limits as before. Worth a look on Vercel.
- Webkit and phone e2e projects were not run (chromium only, as asked).
- The new e2e relies on the 5 s poll interval to see "Drawing" after reload; with the fake driver this was stable in the one run.
