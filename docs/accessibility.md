# Accessibility statement

Jobsmith aims at WCAG 2.2 level AA. This page says what is tested, by which check, and where the limits are. Each public line ends with `Check:` and the job or record that tests it, so a line with no check does not belong here.

## Tested on every pull request

The `e2e` job in `.github/workflows/ci.yml` runs these on every pull request.

- Every page has zero axe violations in light and dark, in Chromium and WebKit. Check: `e2e` job, `tests/e2e/axe-routes.spec.ts` (the list of pages is `tests/e2e/routes.ts`, and `tests/unit/a11y-routes.test.ts` in the `build` job fails when a page is missing from it).
- The board works from the keyboard alone: a digit moves the focused card to its column, `c` opens Close, the Move to menu works with Enter and the arrow keys, and focus lands on the moved card. Check: `e2e` job, `tests/e2e/keyboard-board.spec.ts`.
- Every dialog opens from the keyboard, keeps focus inside while Tab and Shift+Tab cycle, closes on Escape and gives focus back. Check: `e2e` job, `tests/e2e/keyboard-dialogs.spec.ts`.
- Drill and Quick-fire run from the keyboard. Check: `e2e` job, `tests/e2e/keyboard-dialogs.spec.ts`.
- The phone layout at 390 px has no axe violations on the board and a job page. Check: `e2e` job, `phone` project, `tests/e2e/keyboard-dialogs.spec.ts`.
- Dialogs, sheets and menus are scanned open, in both colour schemes. Check: `e2e` job, `tests/e2e/scan-open.ts` used by the spec of each screen.

## Checked by hand for each release

These need a person and a screen reader, so they are recorded in the pull request that cuts each release, with the date and what was found.

- VoiceOver on macOS Safari and on iOS Safari through sign-in, a board move, a job page and Listen. Check: recorded in the pull request for the release (the release checklist in `docs/releasing.md`).

## Known limits

- Exported PDFs are untagged. This affects the Apply and Research exports.
- Browser voices differ by device, so the Prep screens that read aloud sound different, and some devices have few voices.
- Dragging a card has a keyboard and a menu equivalent on every card, so no move needs a pointer.
- Firefox is covered by a smoke run of the shell and pipeline specs, not by the full sweep.

## Reporting a problem

Open an issue with the `accessibility` label, or write to the project address in `SECURITY.md` when the problem blocks you from using the app. Say the page, the browser and the assistive technology.
