# Look and feel, stage 3: the style-only pieces of draft v10

Screenshots of `feat/look-and-feel` taken on 2026-11-30 by the unslop render tier, signed in as the seeded demo user (database `jobsmith_review_six`): Board, Job page and Companies at 375 and 1280, light and dark, plus the Job page at 1024 in light (the stage strip's narrowest desktop width).

| Item | What changed |
|---|---|
| 1. Three surface levels | Grey backdrop behind the rail and panel, soft grey page panel (the whole screen on a phone), white for cards, dialogs, sheets, menus, toasts and inputs; dark steps each level up. No extra grey layer around a list of cards (Companies cards sit straight on the page); the Board lanes are the one exception, kept at #ececee on the #f4f4f5 panel in light and #111111 on #161616 in dark, the faintest step that still reads as a column. Chips, switch tracks, notes and wells take a tint that reads on any level; inputs a 3:1 border. |
| 2. Cards | Board cards and the Card primitive (Companies, billing plans) are borderless, lifted by a soft shadow in light and by a surface step in dark, with a 2px focus ring; a Board card with its Move menu open has a primary ring. |
| 3. Tabs and switch | One underline slides between tabs; counts are smaller and muted; the pressed segment is a raised white pill on a tinted track. |
| 4. Stage strip | Joined chevrons with the stage name inside, all seven fitting at 1024 with no inner scroll (a long name wraps to two lines), done with a check, current filled and semibold, upcoming pale, skipped struck through. A status line under the strip names the hovered, focused or current stage, its date and "Stage 4 of 7", with Edit stages. On a phone only the current stage shows, with All stages opening every stage as 44px rows. |
| 5. Board card progress | None was ever added; nothing to remove. |
| 6. Card actions | Companies: the tracking actions and Track show on hover and on keyboard focus inside the card and keep their space; on a touch screen a More menu replaces the tracking row, and Track stays visible. |

Not in this stage: Feed redesign and job panel, Companies with logos and descriptions and the profile panel, logos and photos, About the company, Prep mode, the job views.

Not shown in a still: the sliding underline, the hover lift, the hover reveal of card actions. The demo database has no tracked company, so the tracking row and the touch More menu are not in these shots; Track's reveal was checked in the browser.
