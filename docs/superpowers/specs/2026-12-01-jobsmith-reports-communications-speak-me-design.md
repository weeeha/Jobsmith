# Jobsmith: Reports, Communications, Say it out loud, Me

Design, 2026-12-01. Status: waiting for the owner's approval.

## TL;DR

Four additions to Jobsmith, built one at a time in this order: a Reports dashboard that replaces Funnel, a Communications tab on a job, a full-screen speaking practice module called Say it out loud, and a Me page. One rule covers all four: the app has no dead links. Nothing gets a rail item, a card, a tab or a link until its page exists, and a test crawls the demo and fails on any missing page.

## Why

The owner uses Jobsmith for his own job search and shows it as a demo. Four gaps came up while he reviewed the combined preview on 2026-12-01:

- He wants to see numbers about his search (how many jobs, where they stall) as a dashboard he can click into, not one long page.
- A job has no place for the messages and emails about it, and Claude cannot read them through the bridge.
- He practises speaking on a separate site he built by hand. He wants that inside the app as an optional module.
- The app knows his headline and resume text and nothing else about him. He wants a profile page, like a LinkedIn profile, with some view of his skills.

## Goals

- Each feature ships whole: every page it links to exists and has real content, an empty state, and works on a phone.
- The demo account shows all four with made-up data.
- Claude, through the bridge, can read a job's messages and file new ones.
- Each feature is its own branch and pull request, stacked in build order.

## Non-goals

- The server does not connect to a mailbox, and the app does not send mail.
- No chart library. Charts stay hand-made, each paired with a table.
- No speech recognition or scoring of a spoken take.
- No public or shared profile page, no LinkedIn import, no quiz.
- No rewrite of existing Prep (listen, drill, quick-fire). Say it out loud sits beside it.

## Anti-goals

- A link, card or tab that opens a missing page, a "coming soon" page or an empty shell.
- Any of the owner's real data in the repo: real people, companies he applied to, lines from his real prep or debriefs, anything from client work. Drafts, tests, seeds and screenshots use made-up data only.
- Message bodies in logs.
- Invented numbers. A report with no data says so.

## Constraints

- Next.js 16 App Router, React 19, Tailwind v4 tokens, Base UI, Drizzle and Postgres. Reuse the project's components (`DetailTabs`, `FloatPanel`, `Card`, `components/funnel/*`).
- The latest migration is 0019. A merge to `main` deploys production and runs new migrations there, so every merge needs the owner's explicit yes. Never push to `main`.
- Changes under `app/`, `components/` or `lib/` need a `CHANGELOG.md` line under Unreleased.
- `lib/mcp` files may not import the schema, drizzle or the db client. Reads and writes go through `lib/db/scoped`.
- Each screen is checked at 1870, 1280 and 375 wide in Chromium and WebKit, in light and dark, before the owner sees a link.
- Each feature starts with a draft screen the owner approves, then a written plan, then the build.

## The no dead links rule

This is the owner's acceptance rule for the whole piece of work.

- **Order of work inside a feature.** Pages first, links to them last. A rail item, card or tab lands in the same commit as, or after, the page it opens.
- **Crawl test.** A Playwright spec, `tests/e2e/links.spec.ts`, signs in to the demo account and walks every same-origin link it can reach from Home, the rail, the phone More sheet and the search popup. It opens each unique address once and fails on a 404, a 500, an error boundary or a bounce to the sign-in page. It skips sign-out, external links, file downloads and API routes. It also opens every tab of one job and every section of one company profile. It caps how many addresses it opens per route, because the Calendar's month links never end.
- **Route list.** `tests/e2e/routes.ts` already lists the app's routes for the accessibility sweep. The crawl checks itself against it: every listed route is either reached by a link or named in a short list of routes that are unlinked on purpose (`/admin`, which the demo account cannot open, and `/welcome`).
- **Today.** A trial crawl of the demo on 2026-12-01 opened 219 addresses and found none missing. It followed `<a>` links only and did not finish the Calendar's months.
- **Static check.** A unit test asserts that every `NAV_ITEMS` address and every Reports card id maps to a route that exists.
- **When.** The crawl lands with Reports, the first feature, and covers the whole app, so a dead link that exists today is fixed then. It runs again at the end of each feature and in CI.
- **Switched-off modules.** A page that belongs to a module the user has switched off still answers: it says the module is off and offers to turn it on.

## Approaches

**All four as one release, or one at a time.** One at a time, stacked. Each is reviewable alone, and three of the four carry a migration the owner approves at merge.

**Communications, how messages get in.** Three ways were on the table. A: the owner's own Claude files messages through the bridge, plus a paste form. B: paste form only. C: the server connects to Gmail. The owner picked A on 2026-12-01. C needs Google's approval for mail access and puts his mailbox on the server; B is manual.

**Reports, beside Funnel or in its place.** In its place. Funnel already holds most of the numbers, and two pages with the same numbers would drift. `/funnel` forwards to `/reports`.

**Say it out loud, where Words, Phrases and Fixes come from.** A new document kind that Claude writes through the bridge, parsed into items the way question banks are parsed today. The alternative, generating them on the server from prep documents, adds a paid model call and a new prompt to tune; it can come later.

**Me, the skills view.** A strengths and gaps list computed from what the app already stores. The owner was asked what an assessment should tell him and did not say, so this is the builder's call, not his decision: it can be replaced by a quiz later without throwing the page away.

## Feature 1: Reports

**Pages**

- `/reports`: the dashboard. A row of four totals (jobs, applied, interviews, offers) and six cards. The time window control (this search, 90 days, all time) and the search start date move here from Funnel.
- `/reports/[report]`: one detail page per card. An unknown id is a 404.
- `/funnel`: a permanent redirect to `/reports` that keeps `?window=`.

**The six reports** (ids are the address)

| id | Card shows | Detail adds |
|---|---|---|
| `added` | Jobs added per week | Group by week or month; the table of weeks |
| `stages` | How many jobs reached each stage | Conversion from one stage to the next; the jobs behind a stage, linked |
| `response` | Response rate | Split by source and by CV version; waiting and ghosted counts |
| `time` | Median days in each stage | Stage picker; the slowest jobs, linked |
| `outcomes` | Closed jobs by reason | The stage each one closed at; the jobs, linked |
| `companies` | Companies with the most activity | Sort by jobs, furthest stage or last activity; links to the company profile |

**Data.** Everything comes from `lib/funnel/*` and `buildFunnelReport`. No migration. A detail page that needs rows the report does not expose (the jobs behind a number) gets them through a new scoped read in `lib/db/scoped`, not from the client.

**Design notes**

- A card is one link: the whole card opens its detail page. It shows a title that states the question, one small chart and one number.
- Detail pages keep the window in the address, so a link to a report is shareable with its settings.
- Charts are CSS bars or inline SVG, each inside `ChartWithTable`. Colour never carries meaning alone.
- The rail item `funnel` becomes `reports` (label Reports). Tests that name Funnel are updated, not deleted: what `tests/e2e/funnel.spec.ts` asserts about the page's numbers moves to the dashboard and the detail page that now shows each number.
- The window and start date server actions move from `app/(app)/funnel/actions.ts` to the Reports route.

**Done when** the dashboard and all six detail pages render with demo data, each has an empty state for an account with no jobs, `/funnel` forwards, and the crawl passes.

## Feature 2: Communications tab

**Page.** A seventh tab on the job page, `?tab=communications`, label Communications, between Documents and Timeline.

**What it shows**

- Messages newest first, grouped into threads. A thread is the messages that share a thread key, or the same person and subject when there is none.
- Each message: who it is from or to in words ("From Dana Okafor", "To Dana Okafor"), the channel, the date, the subject, and the body cut to three lines with a way to open the rest.
- Add message opens a dialog: direction, channel, person (picked from the job's people, or a typed name), date, subject, body. A message the user added can be edited and deleted. One Claude filed can be deleted.
- Empty state: one sentence, the Add message button, and one line on how to have Claude file a message.

**Data.** One new table, `message`, in migration 0020:

- `id`, `userId`, `opportunityId` (cascade), `personId` (nullable, set null on delete)
- `direction`: `in` or `out`
- `channel`: `email`, `linkedin`, `phone` or `other`
- `counterpart`: the other party's name as text, for when no person is linked
- `subject` (nullable), `bodyMd` (up to 100,000 characters)
- `sentAt`: when the message was sent or received
- `source`: `manual` or `claude`
- `externalId` (nullable): the mail provider's id, so filing the same mail twice changes nothing. A partial unique index on user, job and `externalId` where it is not null
- `threadKey` (nullable), `createdAt`, `updatedAt`

**Bridge.** The contract names twelve tools and six of them are registered today. These two are added to both lists (fourteen named, eight registered) and do not wait for the unbuilt ones:

- `list_messages` (read only): a job's messages with bodies, newest first, with a cap and a cursor.
- `add_message` (write): files one message under a job by slug. It takes an optional person name or address, and matches a person on the job by address, then by name. With an `externalId` it is idempotent.

The tool contract test, the endpoint name list and its snapshot, and the bridge instructions text change with them. `get_job_context` gains a short index of the latest messages. Copy for Claude on this tab includes the messages.

**Message drafts.** Jobs already hold `message_draft` documents. They stay documents. When one is marked sent, the app also files it as an outgoing message, with `externalId` made from the document key and version so it is filed once.

**People.** `person` already has an `email` column, so `add_message` can match by address with no schema change beyond the new table.

**Also touched.** The account export includes messages. Deleting the account deletes them. The demo gets made-up threads on two jobs.

**Not in this feature.** Attachments, sending, a mailbox connection, Timeline entries for messages, and matching mail to a job on the server: Claude decides which job a message belongs to.

**Done when** a message added by hand and one filed through the bridge both show in the tab, the same mail filed twice shows once, `list_messages` returns them, no body appears in the bridge log, and the crawl passes.

## Feature 3: Say it out loud

The owner's site has seven pages: Start, Listen, Words, Phrases, Fixes, Sentences, Long answers. The module brings the same seven into the app. Its content comes from the user's own account, never from the repo.

**Pages.** Full screen, outside the app's rail, with a Close control that returns to where the user came from.

- `/speak`: Start. What the module is, how to use it, the habits to listen for (from Fixes), a ten-minute routine, and the six pages with their counts.
- `/speak/listen`, `/speak/words`, `/speak/phrases`, `/speak/fixes`, `/speak/sentences`, `/speak/long`.

**Optional.** A switch in Settings, off by default, on in the demo. When it is off, no entry point shows, and `/speak` and its pages say the module is off with a Turn on button. When it is on, the entry points are a card on Library and a button on a job's Prep tab, and the pages appear in the search popup.

**On every practice page**

- A bar fixed to the bottom: a timer, Record, Stop, Play. The take stays in the browser's memory and is gone on leaving the page. It is never uploaded.
- A check on each item for a clean take. Checks are saved to the account.
- One at a time: one item per screen in large type, moved by swipe or arrow keys. Shuffle reorders.

**Where each page's content comes from**

| Page | Source |
|---|---|
| Sentences | The `Say` blocks of the user's question banks, one sentence per line, grouped by bank |
| Long answers | The `Long version` blocks, with a target time worked out from the word count |
| Listen | The audio tracks the app already builds for listen mode |
| Words | The Words section of a speaking sheet: the word, its stressed syllable marked, an optional note |
| Phrases | The Phrases section: grouped lines (start an answer, bridge, finish a claim, rescue) |
| Fixes | The Fixes section: what was said next to the clean version |

**Speaking sheet.** A new document kind, `speaking_sheet`, on the Prep tab beside question banks. It is markdown with three headings (Words, Phrases, Fixes) in a format the builder defines and documents in the bridge instructions, so Claude can write one with the existing `write_document` tool. A parser turns it into items when it is saved, and reports lines it cannot read as warnings the way question banks do. The format reaches Claude through the bridge instructions text in `lib/mcp/instructions.ts`; the kind itself comes from `ARTIFACT_KIND_VALUES`, which `write_document` already reads.

**Item keys and versions.** Each item has a key made from its kind and its normalised text, the way question keys are made. A fix is keyed on its clean version. Saving a new version of a sheet replaces that document's items. A check belongs to a key, so a line that did not change keeps its check and a reworded line starts unchecked.

**Which answers count.** Sentences uses the rule listen and drill already use: a question's `Say` block, or its first spoken block when there is none. Sentences are split when the page is read, from the stored blocks. Every bank counts, with banks of open jobs first.

**Hear.** Words and Phrases have a Hear button that uses the browser's own speech synthesis. The Listen page uses the app's existing audio. This is the builder's call: the app's paid speech pipeline for several hundred single words is not worth its cost.

**Data.** Migration 0021 widens `artifact_kind_check` to allow `speaking_sheet` and adds two tables: `speak_item` (the parsed Words, Phrases and Fixes: user, document, kind, group, position, text, stress or said text, a stable item key) and `speak_check` (user, item key, checked at). Sentences and Long answers are read from `prep_question` and are not copied. The switch lives in the profile's prep settings document and is read through one helper, used by the `/speak` pages, the Library card, the Prep tab button and the search popup. The demo seed sets it on.

**Prep mode.** The open proposal from the handoff (Task 6, Prep mode) is closed by this module. The owner confirms that by approving this document.

**Done when** all seven pages render in the demo with made-up lines, a sheet written through the bridge shows up as items, a take can be recorded and played back in Chromium and WebKit, checks survive a reload, the module can be switched off and on, and the crawl passes in both states.

## Feature 4: Me

**Page.** `/me`, with a rail item Me after Library. On a phone it sits in the More sheet.

**Sections**

- Header: name, headline, location, links.
- About: a short paragraph.
- Experience: role, company, dates, a few lines each.
- Skills: named skills in groups.
- Education: optional.
- Strengths and gaps (see below).

Every section can be edited in place and has an empty state with an action. Fill from resume reads the stored resume once and proposes the sections for the user to accept or change, using the same extraction path onboarding uses.

**Data.** Migration 0022 adds one column to `profile`: `me`, a versioned document (about, location, links, experience, skills, education), validated on read like the other profile documents. The resume text stays as it is and stays the source the CV, cover letter and fit scoring read. Editing Me does not rewrite the resume. The bridge's `get_profile` returns the Me document.

**Strengths and gaps.** Computed on the page, nothing stored, no model call:

- **From prep.** For each question bank section, the share of questions marked solid, okay and shaky. The weakest sections link to a drill.
- **From postings.** For each skill the user lists, how many of the saved jobs' postings mention it.
- **From fit scoring.** The gaps recorded on the most recent scored jobs, as written, each with its job.

With no prep marks, no saved jobs or no scored jobs, the matching block says what would fill it.

**Not in this feature.** A quiz, a public profile, generating the resume from Me, and a model-written summary of gaps.

**Done when** the page renders for the demo's made-up person, each section can be edited and survives a reload, Fill from resume proposes sections from the demo resume, the three strengths and gaps blocks show real counts and their empty states, and the crawl passes.

## Build order and branches

| # | Branch | Stacked on | Migration |
|---|---|---|---|
| 1 | `feat/reports` (holds this document and the crawl test) | `fix/demo-review-polish` | none |
| 2 | `feat/communications` | `feat/reports` | 0020 |
| 3 | `feat/speak` | `feat/communications` | 0021 |
| 4 | `feat/me` | `feat/speak` | 0022 |

If the order changes, the migration numbers follow the new order. Each branch gets its own pull request once the owner says to push.

## Left to the builder

- The exact look of each screen, within the project's components and tokens. Each starts as a draft the owner approves.
- The speaking sheet's markdown format and its parser's warnings.
- Thread grouping details and the cap on `list_messages`.
- Which icon each new rail item and tab uses, from the project's icon set.
- The made-up demo content for all four features.
