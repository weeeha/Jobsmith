# SDD ledger: plan docs/superpowers/plans/2026-12-01-jobsmith-job-illustrations.md

Spec: docs/superpowers/specs/2026-11-30-jobsmith-job-illustrations-design.md
Branch: claude/ai-job-illustrations-5b173d (worktree angry-rhodes-51aa11). Start HEAD 01513a3.
Machine load at start: ~290 (uptime). Timing-based test failures are unproven until rerun at low load.

## Pre-flight scan

| Pair / task | Produces vs consumes | Finding |
|---|---|---|
| T1 > T5 | claimPending, reclaim, setScene, settle, anyScene, runsSince, deleteOtherStyles | Consistent after the plan's self-review fixes (started_at guard). |
| T1 > T9 | character.get/claim/settle/acceptAll, photo.* | redoCharacter needs to set a done/failed family back to pending; T1 has no character.reclaim. Ruling A. |
| T2 > T3 | Scene, SceneScale, IllustrationStyle, CharacterFamily, STYLE_FAMILY | Consistent. |
| T2 > T5 | describeScene, fake describe_scene handler | Consistent; T5 counts fake AI calls. |
| T3 > T5, T9 | buildScenePrompt, buildSheetPrompt | Consistent. |
| T4 > T5, T9 | ImageDriver, fakeImageCalls, toWebp, Env.ILLUSTRATE | Consistent. T5 "REFUSE scene" test must seed the scene through claimPending, since sanitize keeps the word. |
| T5 > T6 | queueIllustration, illustrateSafely, IllustrateDeps | Consistent. |
| T6 > T8 | set/makeDefault/redraw/newScene actions, preferences.illustrationStyle | Consistent. |
| T7 > T8 | /jobs/[slug]/illustration?style=&v= | Consistent. |
| T7 > T9 | /settings/character/image | T7 creates the route before T9's page; fine. Settings is a single page today. Ruling B. |
| T10 | public/demo/illustrations from non-nick test images | Generic-figure card and comic images exist. Consistent. |
| T11 | owner-only | Not dispatched; handed to Nick. |
| Each task | tests vs code vs files | No task tests something it does not build. T3 snapshot is a real assertion. |

Ruling A: T1 adds `character.reclaim(family, now)` (pending plus new started_at when not pending), and character.settle uses the same started_at guard as job rows. Why: T9's redo needs it. Cost if wrong: one extra method.
Ruling B: T9's "settings navigation" means a "Your character" section linking from app/(app)/settings/page.tsx to a new page app/(app)/settings/character/page.tsx. Why: settings is one page today. Cost if wrong: link placement.

## Tasks
Task 1: dispatched (base 01513a3, sonnet)
Task 1: implementer DONE_WITH_CONCERNS e1ae941. Concern (typecheck errors in .next/dev/types) checked: pnpm typecheck clean on rerun, stale generated files. Deviations accepted: character.claim takes now; character.settle has no modelId/error (no columns); StoredScene placeholder for Task 2.
Task 1: complete (commits 01513a3..e1ae941, review clean, Approved; 6 Minor noted)
Parked for later tasks: (P1) bytea custom type has no driver mapping; Task 7's route must confirm bytes round-trip under node-postgres, not only PGlite. (P2) photo.deleteIfOlderThan is per-user; Task 9 calls it lazily per user, which matches the plan. (P3) ILLUSTRATION_STYLE_KEYS lives in lib/db/schema/illustration.ts; Task 2's values.ts should import it rather than repeat the list.
Task 2: dispatched (base e1ae941, sonnet)
Task 2: implementer DONE_WITH_CONCERNS a432ef3 (Task 1 test scenes updated to valid Scene after narrowing; typecheck concern rechecked below)
Correction: the Task 1 note "typecheck clean on rerun" was wrong; `timeout` is not installed on this Mac, so that check never ran (exit 127). Real cause: stale gitignored .next/dev/types/validator.ts naming app/offline/page from another branch. Removed it; `pnpm typecheck` exits 0 at a432ef3. Rule for later dispatches: if typecheck errors appear only under .next/dev/types, delete that folder and rerun.
Note for review: scaleFromSize("5000+") gives large (brief: 501 to 5000 large, above huge).
Task 2: review Approved with 1 Important (instructions test asserts only /company/i, would pass without the no-naming sentence). Fix round 1 to original implementer.
Task 2: minor (deferred): scaleFromSize("5000+") gives large; "N+" arguably means above N (huge).
Task 2: minor (deferred): free-text sizes like "Founded 2015, 50 staff" read 2015 and give huge.
Task 2: minor (deferred): fake film/bank/"Size: Not stated" branches untested.
Task 2: minor (deferred): lib/ai/fake.ts now imports scene.ts at runtime (zod + drizzle schema via values.ts).
Task 2: minor (deferred): instructions say "under 160 characters" but schema accepts exactly 160.
Task 2: minor (deferred): stray blank lines in illustration-scoped.test.ts scene helper; long line in scoped-isolation scene.
Task 2: fix round 1/5 (1 addressed, 0 open; commits a432ef3..4bdfc79)
Task 2: complete (commits e1ae941..4bdfc79, review clean after fix round 1)
Ruling: commit trailer stays "Co-Authored-By: Claude Opus 5.5" on subagent commits. Why: the session's attribution instruction names it and one trailer per branch is simpler to audit. Cost if wrong: trailer text only.
Task 3: dispatched (base 4bdfc79, sonnet)
Ruling: Task 3 makes the copied sheet and figure text person-neutral (them, not him). Why: app users are not all men; the test prompts were written for Nick. Cost if wrong: likeness drift for male users is unproven; Task 11 checks with Nick's sheets.
Task 3: implementer DONE 3825647 (also generalised Nick-specific face and clothing words in the sheet text; accepted, the likeness comes from the reference photo)
Task 3: complete (commits 4bdfc79..3825647, review clean, Approved)
Task 3: minor (deferred): sheet text generalised beyond pronouns (accepted by controller ruling above; Task 11 checks likeness).
Task 3: minor (deferred): SCENE_TEXT_LIMIT in styles.ts duplicates SCENE_TEXT_MAX in scene.ts; import it.
Task 3: minor (deferred): injection test's sceneLine is the whole prompt; rename or slice.
Task 3: minor (deferred): sanitizer slices after trim (trailing space, surrogate split); empty fields give "Wearing , with ."; double period after metaphor.
Task 3: minor (deferred, plan-mandated wording): "a small team company" / "a vast company" reads awkwardly.
Task 3: minor (deferred): buildSheetPrompt tested only for comic; no em dash / exclamation scan over blocks.
Task 4: dispatched (base 3825647, sonnet)
Task 4: implementer DONE 0802434 (sharp 0.35.6). Self-reported concerns: stderr not logged (stricter), fake fixture path from cwd, timeout kills bash only (grandchild may run on), no cache reset helper.
Task 4: review Approved with 2 Important (timeout kills bash only, paid codex grandchild survives; no "--" before prompt so a leading "-n" hits the dry-run flag). Fix round 1 to original implementer.
Task 4: minor (deferred): killed===true maps maxBuffer overflow to image_timeout.
Task 4: minor (deferred): zero-byte output accepted as ok.
Task 4: minor (deferred): timeoutMs 0 means default, undocumented.
Task 4: minor (deferred): fake driver fixture path from process.cwd().
Task 4: minor (deferred): temp-folder test counts shared tmpdir entries; duplicate readFileSync import.
Task 4: minor (deferred): VERCEL any non-empty vs AI parser === "1"; command ?? "" hides invariant.
Task 4: fix round 1/5 (2 addressed, 0 open; commits 0802434..0de6a5e). Controller planted check: old local.ts makes both new tests fail (2 failed, 9 passed); file restored, tree clean.
Task 4: minor (deferred): 200 ms settle before the grandchild pid check may flake under heavy load; stub header comment stale ("sleeps 5 s").
Task 4: complete (commits 3825647..0de6a5e, review clean after fix round 1)
Task 5: dispatched (base 0de6a5e, sonnet)
Task 5: implementer DONE bb06d6d. Note: under my ruling, a closed job's run returns without settling, so its row stays pending; reclaim only acts on non-pending rows, so a reopened job could be stuck pending. Revisit after review (ruling may need to become: closed job settles failed with reason "closed", no image).
Task 5: review Needs fixes, 2 Important: (1) illustrateSafely catch path settles with the current row's startedAt, can fail a newer run; (2) closed job leaves row pending forever (caused by my ruling).
Ruling (replaces the earlier closed-job ruling): queueIllustration returns "not_found" for a closed job and creates no row; a run that finds its job closed after queueing settles its own row failed with error "job_closed", guarded by its own startedAt, writing no image. Why: spec says illustrateSafely never leaves a row pending; a failed row can be reclaimed when the job is reopened. Cost if wrong: a reopened job needs one Redraw.
Task 5: minor (deferred): late settleFailed and late setScene untested; cap check and claim not atomic (small overshoot accepted); console.warn/info noise in failed-path tests; ms always 0 under fixed clock; Scene cast at run.ts:156; ok("failed") after a late setScene.
Task 5: fix round 1/5 (2 addressed, 0 open; commits bb06d6d..9533e4c)
Task 5: minor (deferred): illustrateSafely's claim read and illustrateOpportunity's own read are separate; a reclaim between them makes the catch's settle a no-op (safe, but "settles its own claim" not strict). Cleaner: pass the claim in.
Task 5: complete (commits 0de6a5e..9533e4c, review clean after fix round 1)
Task 6: dispatched (base 9533e4c, sonnet)
Task 6: implementer DONE 8948d4f. Used git stash for RED evidence (shared stash); checked: stash list empty, tree clean. Added a no-stash rule to context.md. Deviations: savePreferences keeps illustrationStyle (form has no field), startOfUtcDay exported from run.ts, redraw/new scene return off/capped before changing anything. Trailer says Sonnet 5.5 (accepted).
Task 6: complete (commits 9533e4c..8948d4f, review clean, Approved)
Task 6: minor (deferred): rapid-click test is sequential, no Promise.all concurrency test.
Task 6: minor (deferred): newSceneAction maps not_found/exists to "pending" without reading the row; pending/off/capped no-op paths of newScene and redraw untested.
Task 6: minor (deferred): add-job catch logs DEFAULT_STYLE instead of the user's style.
Task 6: minor (deferred): closed jobs rejected with not_found by all three actions (unrequested, consistent with Task 5 ruling).
Task 6: minor (deferred): style list duplicated in lib/preferences/schema.ts (kept equal by a test); preference saves are whole-JSON read-modify-write.
Task 7: dispatched (base 8948d4f, sonnet). Carries P1: confirm bytea round-trip under node-postgres.
Task 7: implementer DONE b14cfbc. P1 CLOSED: bytes round-trip under node-postgres (10 B, 200 KB random, photo), returned as Buffer; throwaway DB dropped. Signed-out response is 401.
Ruling (for Task 9): the uploaded photo is converted with toWebp before photo.put, because the photo route always serves image/webp. Cost if wrong: one conversion.
Task 7: review Approved with 2 Important (photo=1 cached immutable at a fixed URL; photo served as image/webp regardless of bytes). Controller adds: character sheets also change at a fixed URL on redo, so the same stale-cache risk applies. Fix round 1.
Ruling: the character route (sheets and photo) sends `Cache-Control: private, no-store`; job images keep the immutable header with the v param. Both routes add `X-Content-Type-Options: nosniff`. The photo branch serves only bytes that start with RIFF....WEBP, otherwise 404. Why: no version param exists for sheets or photo, and the page is small. Cost if wrong: a few extra image requests on the character page.
Task 7: minor (deferred): no signed-out test for photo=1; no test for failed row or done row with null image; webp() copies bytes per request; 404/401 without Cache-Control.
Task 7: fix round 1/5 (2 addressed, 0 open; commits b14cfbc..3d56429)
Task 7: minor (deferred): no 11-byte or RIFF-without-WEBP boundary tests; full suite not rerun after the fix (Task 8 runs it).
Task 7: complete (commits 8948d4f..3d56429, review clean after fix round 1)
Task 8: dispatched (base 3d56429, sonnet)
E2E: created dedicated database jobsmith_illustrations_e2e; context.md now forbids the .env DATABASE_URL (jobsmith_figma_prep) for Playwright/reset-db. Port 3710.
Task 8: implementer DONE 42617c1. E2E on jobsmith_illustrations_e2e, port 3710, chromium + webkit pass. Concerns: DEMO_MODE=true in .env breaks first-run.spec (added DEMO_MODE=false to the E2E rule); pnpm lint fails with 2 no-restricted-imports errors in the Task 7 route files (real, Task 7 regression) plus 4 in gitignored cli/dist (build output, ignore).
Controller observation for review: screenshots show a flat beige band; spec 4.3 says soft horizontal bands and grain. Style control selected state hard to see in the screenshot.
Task 7: late finding (lint): route files import @/lib/db/client, which the repo's eslint no-restricted-imports forbids. Fix dispatched to the Task 7 implementer (fix round 2) while Task 8 is in review.
Task 8: review Needs fixes, 3 Important: e2e never asserts fallback band before image (band never seen rendered); selected style nearly invisible (WCAG 1.4.11); title card unbounded at 640-800 px. Screenshots were the fake image, not the fallback. Fix round 1.
Task 8: minor (deferred): optimistic style highlight may flicker; polling stops silently after 2 min; loadIllustration failure would crash the job page (should degrade to fallback); no unmount-while-pending test; Redraw/New scene not clicked in e2e; no e2e RED run; check-tokens has no contrast rules (luma test substitute).
Task 7: fix round 2/5 (lint finding addressed, 0 open; commit 5ae5ed5). Task 7 stays complete.
Ruling: Task 8 card stacks below md (768) instead of 640. Why: the band is too short for an overlaid card at 640-767 px. Cost if wrong: one breakpoint. Spec 4.5 says phone widths stack; 640-767 now also stacks. Controller saw task-8-fallback.png: waves + grain present; pressed style clearly visible.
Task 8: fix round 1/5 (3 addressed, 0 open; commits 5ae5ed5..03b2b2b)
Task 8: minor (deferred): inside-band check at 800 px not at the 768 boundary; fallback band only checked at 1280.
Task 8: complete (commits 3d56429..03b2b2b excluding 5ae5ed5 which is Task 7's lint fix; review clean after fix round 1)
Task 9: dispatched (base 03b2b2b, sonnet)
Task 9: implementer DONE ed1e7f6. Raised serverActions bodySizeLimit 2mb to 9mb (all actions). Deviations: startCharacter returns claimed families; removeCharacter + character.deleteAll added; photo webp->PNG for driver. Concerns: Safari not run, real driver not exercised, expiry only on page load.
Task 9: review Needs fixes, 4 Important: (1) Redo bypasses the cap (runsSince counts rows by started_at; reclaim reuses the row); also affects job Redraw. (2) A pending row whose process died is stuck forever (reclaim refuses pending; UI hides Redo). (3) startCharacterAction can be called after accept and wipes accepted sheets. (4) bodySizeLimit 9mb global and untested; Vercel caps requests at ~4.5 MB so 8 MB is unreachable anyway.
Ruling 9-1: add table `illustration_run` (id, user_id fk cascade, kind 'job'|'character', created_at, index user_id+created_at); every claimPending, reclaim, character.claim and character.reclaim that actually claims inserts one row in the same scoped call; runsSince counts illustration_run rows since the date. Covers job Redraw too. Cost if wrong: one small table.
Ruling 9-2: STALE_PENDING_MS = 600000 (10 min, IMAGE_TIMEOUT 5 min plus slack). reclaim (job and character) also takes over a pending row whose started_at is older than that. The character page shows Redo for a stale pending sheet; the job header menu's Redraw works for a stale pending row. Polling end shows "Still drawing. Reload to check again." Cost if wrong: a genuinely slow run could be duplicated after 10 min.
Ruling 9-3: startCharacter refuses with "exists" when any user_character row is accepted; the user must press Remove my character first. Cost if wrong: one extra click.
Ruling 9-4: upload limit lowered from 8 MB to 4 MB (spec, brief copy, code), because Vercel rejects bodies over ~4.5 MB; serverActions bodySizeLimit set to "5mb". Add an e2e that uploads a 3 MB PNG through the real page (passes the config) and keep the over-limit browser check at 4 MB. Update spec section 2.3 or 7 where it states the size. Cost if wrong: very large photos must be cropped smaller, which the crop step already does.
Task 9: minor (deferred): photo.get loads the blob to test existence; expired photo with a failed family leaves only Remove; "Use these" disabled without explanation; accept path not atomic; sharp limitInputPixels default; crop relies on browser EXIF orientation.
Task 9: fix round 1 committed 562c745 (planted check reported: 2mb limit gave 413 on the 3 MB upload). Plan file line 353 still says 8 MB: fix in the final wave.
Task 9: fix round 1/5 (4 addressed, 0 open; commits ed1e7f6..562c745)
Task 9: minor (deferred, likely must-fix in final wave): JobIllustration does not re-poll after a stale takeover (poll key style:status); CharacterPanel keys on family@startedAt.
Task 9: minor (deferred): 3 MB noise e2e may exceed 4 MB if Chromium encodes RGBA; "exists" check not atomic with claims; runs before migration not backfilled (one-time undercount).
Task 9: complete (commits 03b2b2b..562c745, review clean after fix round 1)
Task 10: dispatched (base 562c745, sonnet)
Task 10: review Needs fixes, 2 Important: comic row alt text describes the card image (shared scene); unguarded readFile makes demo account creation fail if images are missing. Fix round 1.
Task 10: minor (deferred): insertDone public and bypasses the cap (rename or comment); modelId "demo-premade" ad hoc; 250 KB budget untested; IMAGE_DIR from process.cwd() at module load.
Task 10: fix round 1/5 (2 addressed, 0 open; commits e866a30..655b903)
Task 10: minor (deferred): no "first read ok, second fails" test (correct by construction); a DB error mid-insert leaves some done demo rows (logged).
Task 10: complete (commits 562c745..655b903, review clean after fix round 1)
Final review: dispatched (base 01513a3, opus)
Final review (opus): With fixes. 0 Critical, 6 Important: (1) no row for shown style never draws on open (spec 6 "draw on first open" missing from plan); (2) Redraw wipes the image before the new one exists, failed redraw loses it; (3) JobIllustration no re-poll after stale takeover; (4) illustration errors can 500 the job page; (5) 7-day photo deletion only on page load; (6) migration numbering will collide with wave1 and other branches (0004+).
Ruling F1: the job page queues the shown style on open when there is no row, the job is active and drawing is on and under cap (queueIllustration then after(illustrateSafely)); Redraw enabled when status is null. Cost if wrong: opening many old jobs spends runs, bounded by the daily cap.
Ruling F2: reclaim keeps image; a failed settle sets status and error only; the page shows the last image while a redraw is pending; the image route serves whenever row.image exists. Cost if wrong: a stale image shows during a redraw, which is intended.
Ruling F4: loadIllustration and photo expiry on the job page are wrapped and degrade to the text-only header; photo expiry moves off the job page (character page and upload path only).
Ruling F5: parked as a hosted-beta blocker (single-user local app today); tracked with the sharp pixel limit. Cost if wrong: an abandoned upload's photo stays in the local DB until the character page is opened.
Ruling F6: not a code fix; merge order is Nick's call at merge time (merge this before wave1, or regenerate migrations on rebase).
Final wave also includes cheap minors: anyScene re-check before describeScene; style switch must not bump opportunity.updatedAt; job header polling limit 6 min; sharp limitInputPixels 50 MP in toWebp and the character path; note on the character page that removing the character does not redraw existing job images; plan line 353 8 MB -> 4 MB.
Final fix wave: DONE, commits 655b903..b1dcf34 (5bed897, b2333fe, 2b67035, b1dcf34). 1642 unit/integration pass; e2e chromium 13 pass on jobsmith_illustrations_e2e.
Ruling F7: a first-open drawing runs in after() under the job page's 60 s maxDuration; harmless today because the local driver refuses Vercel. Parked as a blocker for the future gateway driver (needs maxDuration 300 or a queue). Cost if wrong: hosted first-open drawings would be cut off.
Deferred (fix wave): a failed redraw shows the old image with no "redraw failed" note; webkit and phone e2e projects not run in the fix wave.
