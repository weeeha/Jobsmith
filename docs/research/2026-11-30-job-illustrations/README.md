# Job header illustrations: findings

Research behind the job illustration feature, 2026-11-30 to 2026-12-01.
Spec: [../../superpowers/specs/2026-11-30-jobsmith-job-illustrations-design.md](../../superpowers/specs/2026-11-30-jobsmith-job-illustrations-design.md).
Plan: [../../superpowers/plans/2026-12-01-jobsmith-job-illustrations.md](../../superpowers/plans/2026-12-01-jobsmith-job-illustrations.md).

## TL;DR

- A wide scene per job (domain, company size, palette, the designer in fitting clothes) makes jobs recognisable at a glance. Plain words in the prompt are enough for all of that.
- Five styles were tested. **Storybook card** is the default, **comic** holds the owner's likeness best, **collage** can share the card's character sheet, **surrealist** is the most expressive but the domain reads less clearly, **GPT generic** is the weakest.
- Putting the owner's photo straight into a scene looked creepy: photographic face, oversized head. Drawing a **character sheet per style first**, then using only the sheet as the scene reference, fixed it in every style.
- About 20k to 35k ChatGPT-plan tokens per image through `codex-image`, roughly a minute each.

Try the styles side by side: open [switcher.html](switcher.html) as a local file.

## Setup

- Tool: `codex-image` (Codex CLI image tool on the ChatGPT plan), landscape 1672x941, scaled to 960 px here.
- Jobs: three made-up examples, not from the database.
  - Robotics startup, about 30 people, orange and graphite, designer in a work apron.
  - Film tooling company, about 300 people, violet and amber, crew jacket and headset.
  - Fintech bank, about 5,000 people, teal and soft gold, smart blazer.
- Figure: first a generic designer, then the owner drawn from one portrait (the source photo is not in this repo).

## Style against what the header must do

Judged by eye on the 15 scenes with the owner in them.

| Need | GPT | Collage | Card | Comic | Surreal |
|---|---|---|---|---|---|
| Domain is obvious | works | works | works | works | partial |
| Company size reads | works | works | partial | works | partial |
| Expressive, not stock | no gain | partial | works | partial | works |
| Same designer across jobs | broken | partial | partial | works | partial |
| Empty space for the title | partial | works | works | works | partial |

## Verdicts

| Question | Verdict | Note |
|---|---|---|
| Prompt formula | works | Domain, size, palette and figure all come through from plain words. |
| Character consistency | partial | Needs a reference image in every call, or a tight figure description. |
| Real landmarks | partial | Say "fictional city, no real landmarks", or famous skylines appear. |
| Owner's likeness from one portrait | works | Photo as reference failed (creepy, big head). Drawn sheet as reference: in style, normal proportions, still recognisable in 3 of 3 jobs. |

## The likeness lesson

First try, photo passed straight in as the reference. Rejected: the face stays photographic and the head is too big.

| Robotics | Film | Bank |
|---|---|---|
| <img src="img/robotics-card-nick.jpg" alt="robotics card nick" width="300"> | <img src="img/film-card-nick.jpg" alt="film card nick" width="300"> | <img src="img/bank-card-nick.jpg" alt="bank card nick" width="300"> |

Second try: a character sheet drawn per style, then only the sheet as the reference. The card sheet was tried with light and strong stylisation; strong won.

| Card (light) | Card (strong, also used for collage) | Comic | Surrealist | GPT generic |
|---|---|---|---|---|
| <img src="img/nick-sheet-light.jpg" alt="nick sheet light" width="300"> | <img src="img/nick-sheet-strong.jpg" alt="nick sheet strong" width="300"> | <img src="img/nick-sheet-comic.jpg" alt="nick sheet comic" width="300"> | <img src="img/nick-sheet-surreal.jpg" alt="nick sheet surreal" width="300"> | <img src="img/nick-sheet-gpt.jpg" alt="nick sheet gpt" width="300"> |

## All five styles with the owner

| Style | Robotics | Film | Bank |
|---|---|---|---|
| Storybook card (default) | <img src="img/robotics-card-nick2.jpg" alt="robotics card nick2" width="300"> | <img src="img/film-card-nick2.jpg" alt="film card nick2" width="300"> | <img src="img/bank-card-nick2.jpg" alt="bank card nick2" width="300"> |
| Comic panel | <img src="img/robotics-comic-nick2.jpg" alt="robotics comic nick2" width="300"> | <img src="img/film-comic-nick2.jpg" alt="film comic nick2" width="300"> | <img src="img/bank-comic-nick2.jpg" alt="bank comic nick2" width="300"> |
| Editorial collage | <img src="img/robotics-expressive-nick2.jpg" alt="robotics expressive nick2" width="300"> | <img src="img/film-expressive-nick2.jpg" alt="film expressive nick2" width="300"> | <img src="img/bank-expressive-nick2.jpg" alt="bank expressive nick2" width="300"> |
| Surrealist | <img src="img/robotics-surreal-nick2.jpg" alt="robotics surreal nick2" width="300"> | <img src="img/film-surreal-nick2.jpg" alt="film surreal nick2" width="300"> | <img src="img/bank-surreal-nick2.jpg" alt="bank surreal nick2" width="300"> |
| GPT generic | <img src="img/robotics-gpt-nick2.jpg" alt="robotics gpt nick2" width="300"> | <img src="img/film-gpt-nick2.jpg" alt="film gpt nick2" width="300"> | <img src="img/bank-gpt-nick2.jpg" alt="bank gpt nick2" width="300"> |

Notes per style:
- Card: one poetic idea, grainy gouache, warm palette. The bank scene was redrawn so the boat is bigger than the figure.
- Comic: steadiest likeness and the richest scenes.
- Collage: drawn from the card sheet; the figure still matches, so the two styles share a sheet.
- Surrealist: dreamlike plains and floating objects; leans on melting clocks too often.
- GPT generic: polished and literal, looks like stock art, likeness drifts.

## Generic designer (before the owner was added)

| Style | Robotics | Film | Bank |
|---|---|---|---|
| Card | <img src="img/robotics-card.jpg" alt="robotics card" width="300"> | <img src="img/film-card.jpg" alt="film card" width="300"> | <img src="img/bank-card.jpg" alt="bank card" width="300"> |
| Comic | <img src="img/robotics-comic.jpg" alt="robotics comic" width="300"> | <img src="img/film-comic.jpg" alt="film comic" width="300"> | <img src="img/bank-comic.jpg" alt="bank comic" width="300"> |
| Collage | <img src="img/robotics-expressive.jpg" alt="robotics expressive" width="300"> | <img src="img/film-expressive.jpg" alt="film expressive" width="300"> | <img src="img/bank-expressive.jpg" alt="bank expressive" width="300"> |
| Surrealist | <img src="img/robotics-surreal.jpg" alt="robotics surreal" width="300"> | <img src="img/film-surreal.jpg" alt="film surreal" width="300"> | <img src="img/bank-surreal.jpg" alt="bank surreal" width="300"> |
| GPT generic | <img src="img/robotics-gpt.jpg" alt="robotics gpt" width="300"> | <img src="img/film-gpt.jpg" alt="film gpt" width="300"> | <img src="img/bank-gpt.jpg" alt="bank gpt" width="300"> |

The demo mode images in `public/demo/illustrations/` come from this generic set, so demo visitors never see the owner.

## What the findings decided in the build

- Scene from company and posting text, never the company's name or logo in the picture.
- Five styles with a per-job switcher and a "make default" action; card is the default.
- "Make my character": the user uploads a photo, the app draws one sheet per style family (card and collage share one), the user accepts them, and only the sheets feed scenes. The photo is stored as webp and expires.
- A text header with a fallback band whenever there is no image, so a failed or pending drawing never breaks the page.

## Build record

- [build/build-ledger.md](build/build-ledger.md): every task, review, fix round and ruling from the subagent-driven build (11 tasks, 10 built, task 11 is the owner check).
- [build/final-fix-report.md](build/final-fix-report.md): the whole-branch review findings and the fix wave.
- Screenshots: [desktop](build/task-8-desktop.jpg), [phone](build/task-8-phone.jpg), [fallback band](build/task-8-fallback.jpg), [character page desktop](build/task-9-desktop.jpg), [character page phone](build/task-9-phone.jpg).

## Still open

- Task 11, owner check: run with `ILLUSTRATE_DRIVER=local` and `ILLUSTRATE_COMMAND` pointing at `codex-image.sh`, make the character, open 10 real jobs and see whether the company can be named from the picture alone in 8 of 10, check in Safari.
- The schema change is one migration, `0023_job_illustrations`, regenerated on top of main on 2026-12-04; renumber again if another branch lands a 0023 first.
- Before a hosted beta: photo expiry only runs on page load, review the image pixel limit, and first-open drawing must fit the 60 s page limit once a hosted image driver exists.
