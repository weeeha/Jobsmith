# Done card

**Done:** In the existing Jobsmith app, a product designer who is job hunting opens https://jobsmith-lemon.vercel.app on a phone, taps the Demo button on the sign-in page (no account), and within two minutes does three read-only things with the fictional demo data: sees the job board with its seven stages from Saved to Offer, opens one job and reads its Overview tab, and reads on Home which jobs need attention today.
**Out:** Editing in the demo (moving, adding or deleting jobs); public sign-up, billing and the hosted version; the job feed and portal scanner; interview prep (question bank, audio, the Library page); AI job-header illustrations; new assistant chat features; PDF and DOCX export. Full spec: docs/superpowers/specs/2026-09-18-jobsmith-core-design.md
**Checked:** The live link above through its Demo button, in Chrome and Safari on desktop and at a phone width, plus one cold run-through by a visitor who has only the link and the Done sentence.
**By:** 2027-01-31
**State:** open
**Next:** editing in the demo (move, add, delete jobs) · the job feed and portal scanner · interview prep (question bank, audio, Library)

## Checks

- 2026-12-12: cold reader: not passed by the rule, two runs. Run 1 returned 11 guesses on Done and 6 on Out; after two fixes run 2 returned 9 on Done and 3 on Out. Both runs described the right build. Most remaining guesses are detail the linked spec answers (stage names, the Home rule, demo data). Nick answered yes to "is this what you meant".
- 2026-12-17: gap check against the live link (Chromium, 375 px phone width, demo started from the sign-in page). d1 met: Try the demo opened the board in about 11 s with all seven stages (Saved, Applied, Recruiter, Hiring manager, Portfolio / case, Panel / final, Offer); the Quartzline Energy job opened on its Overview tab; Home read "2 things need you today". The Overview is thin for that job: no posting text, pay not set, and "Fit scoring needs AI, and AI is off on this server". o1 to o7 met: the only main commit since the card is the work-pack chore (#87). c1 met, c2 partly (Chromium at phone width only; Safari and desktop not checked), c3 not checked (no cold run-through yet).

## Changes

- 2026-12-12: card written. After run 1, added "existing app" and "read-only" to Done and "Editing in the demo" to Out.
- 2026-12-14: added Next from the Out line (me:scope 1.51.0); the order is a first draft for Nick to set.
