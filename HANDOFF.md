# Handoff: Jobsmith: 2026-12-15
Branch: docs/done-card  ·  PR: https://github.com/weeeha/Jobsmith/pull/89 (draft)  ·  Live: https://jobsmith-lemon.vercel.app

## Goal
Get the Jobsmith done card onto main, then measure how far the live app is from its Done line, so the work up to the card's date (2027-01-31) is a short, known list.

## Done (before this handoff)
- Done card written at the repo root, `DONE.md`: 0f8fc84 (2026-12-12). This commit is in PR #89.
- Next line added to the card (`editing in the demo · the job feed and portal scanner · interview prep`): 9087f2c (2026-12-14). Local only, not in PR #89 yet.
- The tooling the card uses is merged in weeeha/me-skills main and installed as me 1.51.0:
  - #49: the ship check, `done_scan.py rows`, one row per card line.
  - #50: the Next line, and the `done/` folder for closed cards.

## State right now
- Uncommitted: none. The branch is 2 commits ahead of origin/main and 1 behind (#87, which only touches `.claude/settings.json`).
- Remote `origin/docs/done-card` is at 0f8fc84, so 9087f2c and this handoff are unpushed.
- Tests/build: none run. The change is `DONE.md` only.
- `done_scan.py rows DONE.md` was run on 2026-12-14 and printed 13 rows. By was met (48 days left); the other 12 rows still need evidence.
- Blockers: none.

## Decisions made (and why)
- The roadmap lives on the card's Next line, taken from Out and undated. Only the current card gets a date, so the list cannot grow into a backlog.
- The Next order is a first draft. Nick sets the order.
- The cold reader failed twice: 11/6, then 9/3 guesses on Done/Out. Nick said yes anyway on 2026-12-12, and both runs described the right build. The rule ("zero guesses on Done and Out") is unchanged for now.

## Tried and rejected
- none

## Next (do in order)
1. Rebase onto main: `git rebase origin/main`. Then push: `git push --force-with-lease origin docs/done-card`.
2. Before merging, decide whether `HANDOFF.md` should land on main. To keep it out, `git rm HANDOFF.md`, commit, and push.
3. Mark #89 ready (`gh pr ready 89`). Ask Nick before merging, then `gh pr merge 89 --squash`.
4. Run the gap check with the `me:prod-ready` skill against https://jobsmith-lemon.vercel.app:
   - its cold visitor tries the Done sentence on a phone-width window through the Demo button;
   - `python3 ~/.claude/me-skills/skills/scope/scripts/done_scan.py rows DONE.md` gives the rows to fill.
   Mark each row met or not met, with evidence: a screenshot, or the page text. Check Chrome and Safari.
5. Add one line under the card's `## Checks` with the date and the result. Give Nick the not-met rows as the to-do list until 2027-01-31. Do not build anything from Out or Next.

## Verify
`gh pr view 89 --json state` says MERGED, and `DONE.md` on origin/main has a `**Next:**` line. The reply lists every card row as met or not met, each with its evidence.
