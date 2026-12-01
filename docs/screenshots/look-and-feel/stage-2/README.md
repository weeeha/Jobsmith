# Look and feel, stage 2: the other screens and popups

Screenshots of `feat/look-and-feel` taken on 2026-11-30 at 375 and 1280 px, light and dark, signed in as the seeded demo user (database `jobsmith_review_six`). Pages by the unslop render tier; popups (`popups/`) by a Playwright script, 1280 only except Add job, which also has 375. Compare with the draft's artboards (Home, Library, Preferences, Settings, Log in, Drill and the popups) in the artifact.

The Board shots carry two fit chips (82 and 61): AI is off on this server, so the two scores were written into the local demo database for the capture and set back to empty afterwards.

## Gap list

Status: done, kept (the app keeps its own, with the reason), listed (the draft shows something the app lacks; not built), left (outside stage 2 by instruction).

| Screen or piece | Draft | App before | Status |
|---|---|---|---|
| Page headings | 20px, 28px line | 18px | done, every app page |
| Page padding | 20px top, 24px sides | 24px all round | done (16px sides on a phone) |
| Grouped boxes in the panel | wells, hairlines, no cards | bordered cards inside the bordered panel | done: `well` utility and hairline lists |
| Notices | borderless note on surface-2 | bordered muted box | done |
| Home | flat hairline rows, no boxes | three cards | done as wells; flat rows kept for later (wells keep the grouping on a phone) |
| Home meta line | chip "No research yet" | text joined with middle dots | listed: copy change, not style |
| Library header | Quick-fire, Drill outlined; New item filled | New item outlined, outline links showed no border | done |
| Library filters | one row: search, kind 160, tag 160, Show archived, Filter | two rows, muted labels | done |
| Preferences | segmented switches for work modes and seniority | separate outline toggles | done |
| Settings | one filled button (Create token) | three filled | done: Save profile and Save voice outlined |
| Settings time zone | menu radius 12 | vendored combobox | kept (vendored, its own look) |
| Log in and auth pages | panel, mark, 20px title, full-width 36px buttons | card, 16px title | done: login and setup rendered; signup, reset and verify share AuthShell and were not rendered (off on this server) |
| Log in "Try the demo" | outline, full width, note | outline | done; not visible locally (DEMO_MODE off) |
| Drill and Quick-fire | content straight in the panel, Spine in a well, dashed Last line and Guard | card | done as a well; inner reveal boxes kept |
| Funnel (no draft) | | stat cards, outline window links | done: tiles as wells, window as a segmented switch |
| Prep tab | bridge as a section with a code well | bordered box | done as a well |
| Field labels in forms | above the field, 14px medium | 6rem label column | done (`FieldRow`) |
| Dialogs | radius 24, padding 24, 18px title, plain footer | radius 16, tinted footer | done |
| Dialog footer order | Cancel, then the action | the action, then Cancel | kept: changing it changes the tab order |
| Close this job reasons | bordered list, 40px rows | radio list | kept |
| Account menu | to the right of the rail; Theme as an inline group | over the rail; Appearance submenu | done: placement; the submenu is kept (a structure change) |
| Stage detail sheet | 420px sheet, chip "Current" | sheet | matches through the primitives |
| Edit stages rows | hairline rows in one box | bordered row per stage | kept (stepper area, see below) |
| Fit chip words | "82 Good fit" visible | "82" visible, band word for screen readers only | listed |

Left alone by instruction: Companies and Edit company, Feed, the Job page's stage stepper and company block, logos and photos. The draft's newer version (pipeline chevron strip, logo, photo and screenshot-frame styles in `jobsmith.css`) was not applied.

## Motion

Stage 1's micro-interactions carry over: the button press, the switch and tab fades, the dialog rise. The Preferences switches and the Funnel window links use the same 200ms fade. None of it shows in a still.
