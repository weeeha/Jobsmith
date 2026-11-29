# Jobsmith Milestone 24, Company pages: design spec

- Date: 2026-11-29
- Status: draft for owner review
- Scope: Milestone 24 of the Apply and Research cycle. It restates sections 5.6 and 5.7 of `docs/superpowers/specs/2026-11-01-jobsmith-apply-research-design.md` as one milestone and checks every name against the code as built on the local branch `build/research-m23` (head `3195d24`). Where this file and the 2026-11-01 spec disagree, the 2026-11-01 spec wins on behavior and this file wins on names that exist in code today.
- Plan: `docs/superpowers/plans/2026-11-29-jobsmith-m24-company-pages/README.md` (Tasks 44 to 56, the same numbers as the 2026-11-21 plan).

## TL;DR

- Milestone 24 is next in the repo's own order: the Apply and Research README lists Milestones 20 to 24 in sequence (assumption 15), and Milestone 23 was built on `build/research-m23` on 2026-11-28.
- It adds a page per company at `/companies/[id]`: the record, aliases, facts, notes, every job there over time, shared research, people, and the Feed's open roles and role history.
- It makes the company name editable. A rename keeps the old name as an alias; a rename onto another company's name offers a merge. The merge moves jobs, people, documents and feed rows in one transaction and writes an event on each moved job.
- Intake and Track resolve a typed name through the alias table, so a posting under an old name lands on the merged company.
- Everything it needs is already on `build/research-m23` except Feed Milestone 19 (aggregator sources), which only one line of Task 49 needs. So the build branch is cut from `build/research-m23`, not from `main`.
- One table (`company_alias`), one event kind (`company_merged`), no new dependency, no new environment variable, no paid service.

## 1. The problem

Jobsmith keeps one `company` row per employer and hangs jobs, people and company-wide research on it. Three things go wrong today:

1. There is no place to see a company. The Companies list shows a name, its tracking line and research links that open through the company's newest job (`lib/companies/overview.ts`, the `linkJob` rule; `lib/compare/links.ts` says in a comment that Milestone 24 replaces it). A company with no job has research that no link reaches.
2. The name is fixed at creation. `updateCompanyDetails` (`lib/pipeline/details.ts`) edits domain, size, industry, HQ and notes, but not the name, so a typo or a rebrand stays forever.
3. Duplicates have no fix. Intake matches on `name_key` (`lib/companies/name-key.ts`), which folds case and legal suffixes but does not join "Northwind" and "Northwind Labs". Two rows for one employer split its jobs, people, research and tracked roles, and nothing joins them.

## 2. What it does for the owner

- One page answers "what do I know about this employer": every role pursued there, who was met, the research, and what is open now.
- A wrong or old name is fixed in place, without losing links, slugs or CLI commands.
- Two rows for one employer become one, with a preview before anything moves and a record on every moved job afterwards.
- A later posting under the old name lands on the right company without the owner noticing.

No fact about the owner's own job history is needed. Every fixture is fictional (Northwind and Northwind Labs, as in the 2026-11-01 spec).

## 3. Scope and non-goals

In scope (spec 9, Milestone 24 row):
- `/companies/[id]` with seven sections and a phone layout.
- Company-only document edit and paste, reusing `planUpsert` and the base capture of `saveArtifactEdit`.
- Edit company with rename and aliases, called from the company page and from the job page's existing Edit company dialog.
- Merge with its preview, feed rows and events.
- Alias matching in `createOpportunity`, `findActiveDuplicate` and Feed's Track by name.
- Open roles and role history from Feed's tables.
- Links from the Companies list, from compare pages and from the compare 404 page.

Non-goals:
- Undo of a merge. The aliases and events are its record (spec 5.7).
- Splitting a company in two.
- Automatic duplicate detection or a "these look the same" suggestion. The owner starts every rename and merge.
- Alias matching in `lib/import/applications.ts` (a one-time script, left out on purpose in the 2026-11-21 README).
- Feed Milestone 19 aggregator matching. The one line that points it at `resolveCompany` waits for that milestone (Task 49, last step).
- Any change to how tracking works. `tracked` and the tracked link fields keep their only writer, `lib/feed/sources.ts`.

## 4. Where the code stands (checked 2026-11-29 on `build/research-m23`)

Already there and used as is:
- `artifact.source_body_md` (Milestone 20 Task 1), `saveEditInScope` in `lib/artifacts/edit.ts` (Milestone 22 Task 27).
- `lib/compare/*` and the company compare route `app/(app)/companies/[id]/compare/page.tsx` with `carry-actions.ts` beside it (Milestones 21 and 22).
- `lib/research/refresh.ts`, `components/research/refresh-dialog.tsx` with `RefreshDialogTrigger`, and `RefreshTarget = { slug, scope } | { companyId }` in `lib/research/target.ts` (Milestone 23). The company target already exists.
- Feed tables `feed_source`, `feed_item`, `scan_run` (`lib/db/schema/feed.ts`), `company.tracked` and `company.ats_region`, scoped helpers `feedSource`, `feedItem`, writers `lib/feed/sources.ts` (`trackCompany`, `stopTracking`, `updateCompanyLink`, `recordAtsFound` and others) and `lib/feed/items.ts` (`dismissItem`, `restoreItem`, `markSeen` and others), `saveFeedItem` in `lib/feed/save.ts`, components `ItemRow`, `TrackingLine`, `TrackCompanyDialog` under `components/feed/`, `matchAtsBoardUrl` in `lib/intake/ats/match.ts`.
- `event_kind_check` is already built from `EVENT_KINDS` (`lib/db/schema/pipeline.ts`), so a new kind is one line in `lib/pipeline/values.ts`.
- Registry components `detail-view-shell`, `section-header`, `field-row`, `table-view`, `empty-state` under `components/super-ai/`.

Not there yet (this milestone adds them): `company_alias`, `lib/companies/match.ts`, `edit.ts`, `merge-plan.ts`, `merge.ts`, `merge-feed.ts`, `merge-log.ts`, `page.ts`, `open-roles.ts`, `lib/artifacts/company.ts`, `app/(app)/companies/[id]/page.tsx` and `actions.ts`, `components/company/*`, and these scoped helpers: `opportunity.listByCompany`, `opportunity.lockAllForCompany`, `company.deleteById`, `person.deleteById`, `opportunityPerson.listForPersonIds`, `opportunityPerson.countForPerson`, `artifact.moveCompanyDocument`.

Drift from the 2026-11-21 plan, each fixed in the 2026-11-29 plan:
1. The plan said "cut from `main` after Milestones 20, 21 and 23 have merged". None has merged. Milestone 24 needs only Task 1 of Milestone 20, and that is on the stack, so the build starts from `build/research-m23`.
2. The plan marked Tasks 49, 52 (open roles half) and 55 as blocked on Feed. Feed Milestones 16 and 17 are on the stack, so only the aggregator line of Task 49 stays blocked (Milestone 19).
3. The event check rewrite in Task 44 is already done; the task keeps only the test that loops `EVENT_KINDS`.
4. `EXPORT_VERSION` is 3 on the stack, so Task 44 sets it to 4.
5. The next migration is `0018` (after `0017_refresh_columns.sql`).
6. `trackCompany` in `lib/feed/sources.ts` looks a typed name up with `company.findByNameKey` and inserts a company when it finds none. Without a change it can create a company whose key is another company's alias, which breaks the rule "a name key belongs to one company or one alias, never both". Task 45 routes it through `resolveCompany`.
7. `feed_item.company_id` is a single-column foreign key with `on delete set null`, unlike the composite cascading keys on `opportunity`, `person`, `artifact` and `feed_source`. A merge that forgot it would silently null every item's company. The foreign key test in Task 48 reads single-column keys too.
8. The compare 404 page builds its back link from the URL (`backHrefFromCompareUrl`); a company document's back link becomes `/companies/<id>?doc=<key>` in Task 52.

## 5. Design

### 5.1 Data

**`company_alias`** (owned, one file `lib/db/schema/company-alias.ts`, scoped `lib/db/scoped/company-alias.ts`, a row in the isolation test):

| Column | Type | Rule |
|---|---|---|
| `id` | uuid | primary key |
| `user_id` | text | indexed |
| `company_id` | uuid | composite foreign key `company_alias_company_fk` on `(user_id, company_id)` to `company (user_id, id)`, cascade |
| `name` | text | as written |
| `name_key` | text | `companyNameKey(name)` |
| `source` | text | `rename` or `merge`, by check |
| `merged_company_id` | uuid, nullable | no foreign key; the id of a company that no longer exists |
| `created_at`, `updated_at` | timestamptz | |

Unique `company_alias_user_name_key_unique` on `(user_id, name_key)`. Rename, merge, intake and Track check both `company.name_key` and `company_alias.name_key` inside their transaction.

**`event.kind`** gains `company_merged`, appended last to `EVENT_KINDS`. Meta: `{ fromCompanyId, fromName, toCompanyId, toName, counts: { jobs, people, documents }, renamedKeys: { from, to }[] }`.

**Data export** (`lib/export/collect.ts`): `companyAliases` without `userId`; `EXPORT_VERSION` from 3 to 4.

No new column on `company`. `name`, `name_key` and, while untracked, `careers_url`, `ats_kind`, `ats_org`, `ats_region` become editable.

### 5.2 Modules

| Module | Responsibility | Key interface |
|---|---|---|
| `lib/companies/match.ts` | name key, then alias | `resolveCompany(s, name)`, `nameKeyTakenBy(s, nameKey)` |
| `lib/companies/edit.ts` | edit, rename, aliases; absorbs `updateCompanyDetails` | `updateCompany(s, companyId, input)`, `removeAlias(s, companyId, aliasId)` |
| `lib/companies/merge-plan.ts` | pure planner and preview sentence | `planMerge(input)`, `previewSentence(p)`, `renameKey(base, taken)` |
| `lib/companies/merge.ts` | one transaction, events, port | `previewMerge`, `mergeCompanies`, `FeedMergePort`, `NO_FEED`, `MERGE_HANDLED_REFERENCES` |
| `lib/companies/merge-feed.ts` | Feed's side through Feed's writers | `feedMergePort`, `FEED_HANDLED_REFERENCES` |
| `lib/companies/merge-log.ts` | the `[merge]` log line | `logMerge(requestId, ids, counts)` |
| `lib/artifacts/company.ts` | company-only edit and paste | `saveCompanyArtifactEdit`, `pasteCompanyArtifact`, `COMPANY_KINDS` |
| `lib/people/index.ts` | company-level people | `addPersonToCompany`, `updateCompanyPerson`, `removeCompanyPerson` |
| `lib/companies/page.ts`, `open-roles.ts` | page loader, Feed reads | `loadCompanyPage`, `loadOpenRoles` |
| `app/(app)/companies/[id]/page.tsx`, `actions.ts`, `components/company/*` | route, actions, sections, dialogs | |

Full signatures are in the plan's task Interfaces blocks, copied from the 2026-11-21 plan where they still hold.

### 5.3 Behavior

The page, rename, matching and merge rules are spec 5.6 and 5.7 of the 2026-11-01 spec, unchanged. The points a builder most often gets wrong:

- Matching order: exact `name_key` first, then alias, then create. Used by `createOpportunity`, `findActiveDuplicate` and `trackCompany` when it gets a name.
- Rename: one transaction; `name_taken` returns the other company and writes nothing; the old name becomes a `rename` alias unless its key equals the new key; an alias equal to the new key is removed; every job at the company gets a fresh `dedupe_hash`; slugs never change.
- Tracked company: `careers_url`, `ats_kind`, `ats_org`, `ats_region` return `link_locked` here and change through Feed's tracking line (`updateCompanyLink`).
- Merge lock order: the source's opportunities by id, then both company rows by id ascending. Writes in this order: jobs (company, hash, event), people (move or combine), documents (move or `<key>-2`), feed (port), fields, aliases, then delete the source row last.
- Feed during a merge: only the source tracked, its `feed_source` and items move and the target becomes tracked; both tracked, the target's source stays, the source's `saved` and `dismissed` items move to it unless the same external id is already there, and the source's source goes with its other items and scan runs; otherwise only `feed_item.company_id` moves.
- The preview and the write call the same `planMerge`, so the dialog and the transaction cannot disagree.

### 5.4 UI copy

Fixed by the 2026-11-21 plan, carried over unchanged, for owner review (Needs Nick item 3):
- Event: "Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved. research became research-2."
- Preview: "Moves 3 jobs, 4 people (1 matches someone already at Northwind and is combined) and 2 research documents (1 renamed research-2). Northwind Labs becomes an alias." Empty: "Moves nothing. Northwind Labs becomes an alias." Feed suffix: " Its 12 tracked roles move too."
- Collision: "Northwind is already a company." with "Merge into Northwind".
- Toast: "Merged Northwind Labs into Northwind."
- Locked field hint: "Change the link from the tracking line."
- Untracked company: "Tracking checks this company's careers page or job board every few hours and lists new roles on Feed."
- Company kinds refusal: "Only research, fit briefs and people notes can live on a company."
- Linked person refusal: "Unlink this person from the job on its People tab first."

## 6. Testing

Test-driven under `lib/`, as in Core. Unit and integration run on PGlite with the real migrations (`pnpm test`). E2E runs in the existing `apply-chromium`, `apply-webkit` and `apply-phone` projects, whose `testMatch` today is `/(compare|refresh|refresh-in-app)\.spec\.ts$/` and gains `company`.

- Unit: match order, the merge planner (person rule, key renames, 100 character cut, field fill, ATS as one unit, alias skip, the three feed cases, preview sentence forms, purity), the edit schema, page section order and copy, dialogs.
- Integration: alias table constraints and isolation; intake, duplicate check and Track through an alias; rename with rehash and alias; tracked fields locked; merge moving everything with an event per job; lock order with a barrier; rollback on a throwing port; the foreign key test that reads composite and single-column keys from `information_schema`; the feed port's three cases; company-only edit and paste; company-level people; the page loader and open roles.
- E2E: the done-when sentence (rename to a duplicate offers a merge, one page shows both companies' jobs, people, research and tracked roles, the moved job's timeline records it, a posting under the old name lands on the merged company), plus axe in light and dark on the page and both dialogs, and keyboard-only through the merge.
- Manual: the done-when sequence in Chrome and Safari, desktop and phone, on a preview. This needs a pushed branch (Needs Nick item 2).

## 7. Risks

| Risk | What would happen | Where it is pinned |
|---|---|---|
| A merge orphans or nulls rows | jobs or people deleted by cascade, feed items left with no company | Task 48 foreign key test over composite and single-column keys; Task 49 test with the feed tables |
| A key owned twice | a company and an alias with one key, so matching picks either | unique index per table, plus `nameKeyTakenBy` inside every writer's transaction (Tasks 45, 46, 48) |
| A concurrent push during a merge | a job written to the source after it moved | lock order test with a barrier (Task 48) |
| `dedupe_hash` not recomputed | a posting under the old name is not flagged as a duplicate | rename and merge tests (Tasks 46, 48), e2e duplicate warning (Task 56) |
| Stack merge order | `0018` collides with a migration from another lane when branches meet | Needs Nick item 4; regenerate the migration on rebase, never hand-renumber |
| Lane A's uncommitted Feed files | Task 49 and Task 55 build on Feed code that lane A may still change | Needs Nick item 4 |
| Public repo | a pushed branch shows unreleased work | nothing is pushed without Nick's yes |

## 8. Open questions

All are in the plan's "Needs Nick" list with a recommended answer. None blocks Tasks 44 to 52.
