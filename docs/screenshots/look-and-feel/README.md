# Look and feel, stage 1: Board and Job page

Screenshots of `feat/look-and-feel` against the "Jobsmith look and feel draft" (a Design artifact, 2026-11-26). Taken on 2026-11-30 by the unslop render tier (headless Chrome, signed in as the seeded demo user, database `jobsmith_review_six`), at 375 and 1280 px, light and dark.

| Screen | Light | Dark | Draft artboard |
|---|---|---|---|
| Board, 1280 | `board-1280-light.png` | `board-1280-dark.png` | Main (1440 × 900) |
| Board, 375 | `board-375-light.png` | `board-375-dark.png` | PhoneBoard (390 × 844) |
| Job page, 1280 | `job-1280-light.png` | `job-1280-dark.png` | Job (1440 × 1240) |
| Job page, 375 | `job-375-light.png` | `job-375-dark.png` | none (the draft has no phone Job page) |

The draft's artboards could not be rendered next to these: they run on the Design artifact's own runtime, which is not published with the artifact's files. Open the artifact to compare.

## What still differs from the draft

Kept on purpose, because the app has something the draft does not:
- The rail holds Funnel, Feed and (for the owner) Admin, and the notification bell above Settings. The draft's rail has five pages and no bell.
- Phones keep a slim top bar with "Jobsmith" and the bell; the draft's phone board has none.
- Board cards read "at Company" on the second line (the link's accessible name depends on the word "at"); the draft reads "Company, Place".
- The Job page header keeps "Copy context for Claude" and "Original posting".
- The Overview's fit section is the shared fit card (a bordered card, also used elsewhere); the draft draws fit as a plain section.

Listed, not built (the draft shows a feature the app lacks):
- Counts on the Active and Closed switch.
- A breadcrumb ("Board > Hiring manager") above the job title.
- Work mode and pay in the job header's meta row, and the company name as a link.
- Counts on the job tabs.

- On a job page no rail item is current; the draft marks Board. Job pages are not in the navigation, and marking Board `aria-current="page"` there would tell a screen reader the wrong page.
- The current rail item shows a filled icon (added after the draft, on request); the draft's rail is outline only.

Motion (button press, switch and tab fades, card hover shadow, dialog rise) does not show in a still. Try it in the running app.

Small value differences left as they are:
- Row hover is 10% ink (`--surface-hover`); the draft uses 6%.
- Dark `--surface-tertiary` is #262626; the draft's stepper track uses #303030.
- The board fits five open lanes and two empty strips at 1280 with a sideways scroll; the draft's 1440 artboard fits all seven.
