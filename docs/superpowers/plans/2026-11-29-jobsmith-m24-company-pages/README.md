# Jobsmith Milestone 24, Company pages: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every company a page at `/companies/[id]`, make its name editable with aliases, and merge two companies safely, with intake and Track matching an old name.

**Architecture:** `lib/companies` becomes the writer of company rows, aliases and merges. A pure planner (`merge-plan.ts`) feeds both the merge preview and the one-transaction write (`merge.ts`), and Feed's tables are reached only through a port (`merge-feed.ts`) that calls Feed's own writers. The page is a server component over one scoped loader, composed from the registry components, the Milestone 21 to 23 research pieces and Feed's components.

**Tech Stack:** Next.js 16.3.5 App Router (read `node_modules/next/dist/docs/` before route code), Drizzle with generated migrations, Better Auth sessions, Vitest on PGlite, Playwright 1.63. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-29-jobsmith-m24-company-pages-design.md` (this milestone, checked against the code), which restates sections 5.6, 5.7, 6, 7 and 8 of `docs/superpowers/specs/2026-11-01-jobsmith-apply-research-design.md`. Read both. This plan replaces `docs/superpowers/plans/2026-11-21-jobsmith-apply-research/m24-company-pages.md`, keeps its task numbers (44 to 56) and its Contract names, and corrects it where the stack has moved on (spec section 4, "Drift").

> Done when: "Renaming a fictional company to a duplicate's name offers a merge, after which one page shows both companies' jobs, people, research and tracked roles, each moved job's timeline records it, and a new posting under the old name lands on the merged company" (2026-11-01 spec, section 9).

## Build notes (2026-11-29, Tasks 44 to 52 built on `build/companies-m24`)

Tasks 44 to 52 are built. Tasks 53 to 56 (the page UI) wait for Nick's Figma decision. Three pieces moved forward, and Tasks 53 and 54 take them on:
- **Task 53 also does Task 52's link changes:** `CompanyOverviewDoc` loses `jobSlug`, and the Companies list, `documentHrefForCompany` and `backHrefFromCompareUrl` point at `/companies/<id>?doc=<key>`, with their unit tests (`tests/unit/companies-overview.test.ts`, `tests/unit/compare-links.test.ts`). They were held back because the route has no page until Task 53.
- **Task 54 also adds the name field** to the job page's Edit company dialog (`components/job/edit-company-dialog.tsx`). Task 46 renamed the action to `updateCompanyAction` and made it pass `link_locked` and `name_taken` sentences through, but added no field.
- **As built, Task 49 differs from the text below:** when only the source company is tracked, its careers link and ATS fields move with its feed source (the scanner reads the board from the company row). Feed gained `moveSourceToCompany` and `removeSource` (`lib/feed/sources.ts`) and `moveItemsToCompany` and `moveKeptItemsToSource` (`lib/feed/items.ts`). `CompanyPasteInput.kind` is a string checked at run time.

## Branch and starting point

**Branch:** `build/companies-m24`, cut from `build/research-m23` (head `3195d24` on 2026-11-29). Local only: commit, do not push and open no pull request unless Nick says so (the repo `weeeha/Jobsmith` is public and its work branches stay local).

Why not `main`: `main` (`32159cb`) has Core only. This milestone consumes Milestone 20 Task 1, Milestones 21 to 23 and Feed Milestones 16 and 17, which exist only on the local stack. `build/research-m23` holds all of them, plus commit `ba18552`, which makes `pnpm lint` and `pnpm build` pass on that stack.

```bash
git switch -c build/companies-m24 build/research-m23
pnpm install --frozen-lockfile
grep -n "sourceBodyMd" lib/db/schema/artifact.ts                  # Milestone 20 Task 1
grep -n "export async function saveEditInScope" lib/artifacts/edit.ts   # Milestone 22 Task 27
test -f lib/compare/load.ts && test -f lib/research/refresh.ts && echo ok   # Milestones 21 and 23
grep -n "export const feedItem = pgTable" lib/db/schema/feed.ts   # Feed milestone 16
test -f lib/feed/sources.ts && test -f lib/feed/items.ts && echo ok
ls lib/db/migrations/*.sql | tail -1                              # expect 0017_refresh_columns.sql
grep -n "EXPORT_VERSION = " lib/export/collect.ts                 # expect 3
uptime                                                            # load above 50: a timing failure proves nothing
pnpm typecheck && pnpm lint && pnpm test                          # the base is green before Task 44
```

Expected: every grep prints a line, both `test` lines print `ok`, the last migration is `0017_refresh_columns.sql`, and the base suite passes (4,532 tests on 2026-11-28). If the last migration is later than `0017`, another lane has landed in between: take the next free number from `pnpm db:generate`, never hand-number.

Feed Milestone 19 (aggregator sources) is not on the stack. Only the aggregator line of Task 49 needs it; that step checks for it and is skipped when it is absent.

## Global Constraints

- Names in the Interfaces blocks and in the 2026-11-21 README's Contract are binding character for character (`company_alias`, `company_alias_user_name_key_unique`, `company_merged`, `resolveCompany`, `updateCompany`, `mergeCompanies`, `MERGE_HANDLED_REFERENCES`, `FEED_HANDLED_REFERENCES`).
- Every table is reached through the scoped helper (`scopedFor(user.id)`), one file per table under `lib/db/scoped/`, with a row in `tests/integration/scoped-isolation.test.ts`.
- A name key belongs to one company or one alias of the same user, never both. Every writer that sets a company name or inserts a company checks both tables inside its transaction.
- `tracked`, `feed_source` and `feed_item` are written only by `lib/feed/sources.ts` and `lib/feed/items.ts`. `lib/companies` never writes Feed's tables directly.
- Slugs never change on rename or merge.
- Migrations come from `pnpm db:generate --name <name>`; read the generated SQL before committing.
- UI uses semantic tokens only (`pnpm check:tokens`), registry components from `components/super-ai/` before new ones, `LocalTime` for every date, and `correctFocusOnceLost` (`lib/dom/focus.ts`) after each dialog closes.
- Logs carry ids and counts only, never names, titles or text: `[merge] <request id> source=<id> target=<id> jobs people combined documents feed`.
- Copy: no em dashes, no exclamation marks. The fixed strings are in spec section 5.4.
- Fixtures are fictional (Northwind, Northwind Labs). No real employer and no fact about the owner goes into a test or a doc.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (or the model that wrote them). Never `git stash` bare; use a WIP commit.

## Review Focus

1. **A merge forgets a reference to `company`.** `feed_item.company_id` is single-column and `on delete set null`, so a forgotten move nulls items instead of failing. Expected: the foreign key test in Task 48 lists composite and single-column keys, and fails on any column not in `MERGE_HANDLED_REFERENCES` or `FEED_HANDLED_REFERENCES`. Pinned in Task 48 Step 1 (`fk test reads single-column keys`).
2. **Track by name creates a company whose key is an alias.** After a merge, tracking "Northwind Labs" by name must track Northwind, not create a third row. Pinned in Task 45 Step 1 (`trackCompany by an alias name`).
3. **A rename onto a key that differs only by a legal suffix.** "Northwind Inc" and "Northwind" share a key, so this is a capitalization-style rename: no alias, no rehash, no `name_taken` against itself. Pinned in Task 46 Step 1.
4. **Two people at the source who both match one target person, one of them linked to the same job as the target person.** Expected: both combine, the target's link and role on that job stay, no duplicate `opportunity_person` row. Pinned in Task 48 Step 1 (`double combine onto one job`).
5. **A merge where both companies are tracked and share an external id.** The unique `(source_id, external_id)` on `feed_item` must not throw: the source's copy is dropped with its source, the target's stays. Pinned in Task 49 Step 1.

## Needs Nick

Each with the recommended answer first.

1. **Base for the build.** Recommended: cut `build/companies-m24` from `build/research-m23` now, local only. Alternative: wait until Milestones 20 to 23 and Feed are on `main`, which waits on retargeting #22 to #24 and on the stack being reviewed.
2. **Preview check.** The done-when needs a preview in Chrome and Safari (Task 56 Step 5), which needs a pushed branch on a public repo. Recommended: keep it local through Task 56 Step 4 and decide the push when the stack is reviewed; until then the result is "not verified in a preview".
3. **Copy.** Read the strings in spec section 5.4 (event text, preview sentence, collision, toast, hints). Recommended: accept them as written; each lives in one constant.
4. **Lane A first.** Lane A (worktree `all-in`, branch `build/feed-m16-19`) has six uncommitted Feed files. Recommended: commit or close lane A before Task 49, so the Feed writers this milestone adds to do not conflict with lane A's edits.
5. **Track by an alias name.** Recommended: tracking a name that is an alias tracks the company that owns it (Task 45). Alternative: refuse with "Northwind Labs is now part of Northwind." Spec 5.7 names only intake and Feed's aggregator, so this is a gap the 2026-11-01 spec left.
6. **Figma draft.** The 2026-11-01 spec asks for drafts before each milestone plan; none exists for the company page, and the whole-app redesign draft of 2026-11-25 is still waiting for review. Recommended: build Tasks 44 to 52 (no UI) first and draft the page before Task 53.

## Task list

| Task | Title | Files touched (short) | Depends on | Needs |
|---|---|---|---|---|
| 44 | Migration: `company_alias`, `company_merged`, export | `lib/db`, `lib/pipeline/values.ts`, `lib/export` | none | |
| 45 | Alias-aware matching in intake and Track | `lib/companies/match.ts`, `lib/pipeline/create.ts`, `duplicates.ts`, `lib/feed/sources.ts` | 44 | |
| 46 | `lib/companies/edit.ts`: edit, rename, aliases | `lib/companies/edit.ts`, job page action and dialog | 44, 45 | |
| 47 | The merge planner | `lib/companies/merge-plan.ts` | 44 | |
| 48 | `mergeCompanies` and the foreign key test | `lib/companies/merge.ts`, scoped helpers | 46, 47 | |
| 49 | The Feed side of a merge | `lib/companies/merge-feed.ts`, `lib/feed/sources.ts`, `items.ts` | 48 | Feed M19 for its last step only |
| 50 | Company-only document edit and paste | `lib/artifacts/company.ts`, `upsert.ts` | none on this base | |
| 51 | People at company level | `lib/people/index.ts` | 48 | |
| 52 | Company page loader, open roles, links | `lib/companies/page.ts`, `open-roles.ts`, `overview.ts`, `lib/compare/links.ts` | 44, 46 | |
| 53 | The company page, route, list links | `app/(app)/companies/[id]/page.tsx`, `components/company` | 50, 51, 52 | Figma draft (Needs Nick 6) |
| 54 | Edit, rename and merge dialogs and actions | `app/(app)/companies/[id]/actions.ts`, `components/company` | 46, 48, 50, 51, 53 | |
| 55 | Open roles, history, tracking line | `components/company/open-roles.tsx` | 49, 52, 53, 54 | |
| 56 | End to end, docs and ship | `tests/e2e/company.spec.ts`, `playwright.config.ts`, docs | 44 to 55 | preview: Needs Nick 2 |

## Parallel work

After Task 44, Tasks 45, 47 and 50 run in parallel (different files). Task 46 follows 45. Task 48 needs 46 and 47. Task 52 can start after 46 and runs beside 48 to 51. Tasks 49 and 51 follow 48 and run in parallel (`lib/feed` against `lib/people`). Tasks 53 to 56 are serial (shared page and component files). No task adds a dependency, so `package.json` never conflicts.

## Drift fixed in this plan (against the 2026-11-21 file)

| Task | What changed | Why |
|---|---|---|
| all | base is `build/research-m23`, Feed tasks unblocked | spec section 4 items 1 and 2 |
| 44 | the event check rewrite is dropped (done); `EXPORT_VERSION` 3 to 4; migration `0018` | items 3, 4, 5 |
| 45 | `trackCompany` resolves a typed name through `resolveCompany` | item 6 |
| 46 | `atsRegion` is in the schema from the start; tracked link fields point at `updateCompanyLink` | Feed M16 is on the stack |
| 48 | the foreign key test reads single-column keys; two more Review Focus tests | item 7 |
| 49 | not blocked; names Feed's real writers and the two it adds | Feed M16 and M17 are on the stack |
| 50 | no longer waits on Milestones 20 and 22 | both pieces are on the base |
| 52 | `backHrefFromCompareUrl` gets the company page link | item 8 |
| 53 to 55 | names the existing `app/(app)/companies/[id]/` folder and Feed's components | the compare route and Feed UI already exist |
| 56 | the real `apply-*` regex, local e2e setup, the preview step is Nick's call | Needs Nick 2 |

## My calls (made while writing this plan)

1. Milestone 24 is next because the Apply and Research README orders 20 to 24 and Milestone 23 is built; Milestones 20 (tasks 2 to 15) and 19 stay open on their own blockers.
2. Kept task numbers 44 to 56 and every Contract name, so the 2026-11-21 README's tables and the 2026-11-01 spec's references still point at the right task.
3. Folded the Track-by-name alias fix into Task 45 instead of a new task: same function, same test file family.
4. Feed's writers gain three small functions (Task 49) instead of `lib/companies` writing Feed's tables, keeping Feed the only writer.
5. Task 48 commits green with an `AWAITING_FEED_PORT` list that Task 49 removes, rather than merging Tasks 48 and 49 into one large task.
6. This docs branch is cut from `main` (docs need no code); the build branch is cut from `build/research-m23` (the code needs it).

---

### Task 44: Migration: `company_alias`, the `company_merged` event kind, export

**Files:**
- Create: `lib/db/schema/company-alias.ts` (export it from `lib/db/schema/index.ts`), `lib/db/migrations/0018_company_alias.sql` (generated: `pnpm db:generate --name company_alias`; take the number the generator gives), `lib/db/scoped/company-alias.ts`
- Modify: `lib/pipeline/values.ts` (`EVENT_KINDS` gains `company_merged`, last), `lib/db/scoped/index.ts` (`Scoped.companyAlias`), `lib/pipeline/event-text.ts`, `lib/export/collect.ts` (`companyAliases`, `EXPORT_VERSION` from 3 to 4)
- Unchanged: `lib/db/schema/pipeline.ts`. Its `event_kind_check` is already built from `EVENT_KINDS` with `sql.raw` (line 238 on the base), so the generated migration rewrites the check by itself. Read the SQL and confirm it lists every kind plus `company_merged`.
- Test: `tests/integration/scoped-isolation.test.ts`, `tests/integration/migrations.test.ts`, `tests/integration/company-alias-scoped.test.ts`, `tests/unit/event-text.test.ts`, `tests/integration/export.test.ts`

**Interfaces:**
- Consumes: `company_user_id_id_unique` (exists), `EVENT_KINDS` as it stands on the base: `created`, `stage_moved`, `closed`, `reopened`, `note`, `interview_scheduled`, `document_sent`, `artifact_pushed`, `next_action_done`, `prep_drilled`, `artifact_generated`, `research_acknowledged`, `posting_gone`. Keep every entry; append `company_merged`.
- Produces: table `company_alias` as the Contract; `companyAliasQueries(db, userId)`:

```ts
export type CompanyAliasRow = typeof schema.companyAlias.$inferSelect;
export type CompanyAliasFields = Omit<typeof schema.companyAlias.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt">;
findByNameKey(nameKey: string): Promise<CompanyAliasRow | null>;
listForCompany(companyId: string): Promise<CompanyAliasRow[]>;
listAll(): Promise<CompanyAliasRow[]>;
insert(values: CompanyAliasFields): Promise<CompanyAliasRow>;
deleteById(id: string): Promise<CompanyAliasRow | null>;
reassign(fromCompanyId: string, toCompanyId: string, mergedCompanyId: string): Promise<number>; // sets company_id, source 'merge', merged_company_id; returns the row count
```

- [ ] **Step 1: Write the failing tests**

```ts
it("unique on (user_id, name_key): a second alias with the same key for the same user throws constraint company_alias_user_name_key_unique; another user may reuse it", ...);
it("source accepts 'rename' and 'merge' only; merged_company_id has no foreign key (a random uuid is accepted)", ...);
it("deleting the company cascades its aliases", ...);
it("the event check accepts every entry of EVENT_KINDS, including company_merged and each kind earlier cycles added, and rejects 'bogus'", ...); // loops EVENT_KINDS
it("reassign moves every alias of one company to another with source 'merge' and merged_company_id set", ...);
// isolation: B cannot read, delete or reassign A's aliases; insert ignores a smuggled userId
// event-text: company_merged meta { fromName: 'Northwind Labs', toName: 'Northwind', counts { jobs: 3, people: 4, documents: 2 }, renamedKeys [{ from: 'research', to: 'research-2' }] } reads
//   'Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved. research became research-2.'; 1 job and 1 person read singular; no renames drops the last sentence
// export: companyAliases holds rows without userId; EXPORT_VERSION is the previous value plus one
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/company-alias-scoped.test.ts tests/integration/migrations.test.ts tests/unit/event-text.test.ts`
Expected: FAIL, `schema.companyAlias` is undefined and `company_merged` is not an event kind.

- [ ] **Step 3: Implement**

Table: uuid `id`, `user_id` with index, timestamps, `company_id` uuid with composite foreign key `company_alias_company_fk` on `(user_id, company_id)` to `company (user_id, id)` cascade, `name`, `name_key`, `source` with a check, `merged_company_id` uuid nullable, unique `company_alias_user_name_key_unique`. Append `company_merged` to `EVENT_KINDS`, then `pnpm db:generate --name company_alias` and read the SQL: it creates the table and drops and re-adds `event_kind_check` with the new kind. `eventText` wording above is this plan's own (spec: "wording in `lib/pipeline/event-text.ts`, fixed in the Milestone 24 plan"); plural rule `1 job`, `n jobs`, `1 person`, `n people`, `1 document`, `n documents`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/integration tests/unit && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/db lib/pipeline lib/export tests
git commit -m "feat(companies): company_alias table, company_merged event, export"
```

**Acceptance:**
- Spec 4: `company_alias` columns and unique key, `event.kind` gains `company_merged` keeping every earlier kind, the data export adds `companyAliases` and its version goes from 3 to 4 (earlier milestones on the stack already raised it to 3).
- Spec 5.7 "wording in `lib/pipeline/event-text.ts`, fixed in the Milestone 24 plan": fixed in the test above.
- A row for the new table in the isolation test (spec 7).

---

### Task 45: Alias-aware company matching in intake and Track

**Files:**
- Create: `lib/companies/match.ts`
- Modify: `lib/pipeline/create.ts` (`createOpportunity`, the `tx.company.findByNameKey` lookup before `tx.company.insert` at line 70 on the base: resolve through `resolveCompany`, hash and duplicate check use the resolved company's name), `lib/pipeline/duplicates.ts` (`findActiveDuplicate` resolves the typed name first), `lib/feed/sources.ts` (`trackCompany`, the `tx.company.findByNameKey(companyNameKey(name))` at line 76 before the insert at line 89: resolve through `resolveCompany`)
- Test: `tests/unit/companies-match.test.ts` (against PGlite), `tests/integration/pipeline-create.test.ts`, `tests/integration/intake-add-job.test.ts`, `tests/integration/feed-sources.test.ts`

These are the only two places that insert a company on the base (`grep -rn "company.insert(" lib app` lists exactly them). Both must resolve aliases, or a new row can take a key an alias already owns.

**Interfaces:**
- Consumes: `companyNameKey`, `Scoped.company.findByNameKey`, `Scoped.companyAlias.findByNameKey`.
- Produces:

```ts
export type CompanyMatch = { company: CompanyRow; via: "name" | "alias" };
export async function resolveCompany(s: Scoped, name: string): Promise<CompanyMatch | null>; // name_key first, then alias; null when neither
export async function nameKeyTakenBy(s: Scoped, nameKey: string): Promise<{ company: CompanyRow; via: "name" | "alias" } | null>; // the same lookup by key, used by rename and merge
```

- [ ] **Step 1: Write the failing tests**

```ts
it("match order: an exact name key wins over an alias; an alias key returns the owning company with via 'alias'; neither returns null", ...);
it("a legal suffix still folds: 'Northwind Inc' matches the company 'Northwind' (companyNameKey)", ...);
it("createOpportunity for 'Northwind Labs' after the company was renamed from that name lands on the renamed company and creates no second company", ...);
it("createOpportunity creates a company only when neither table matches", ...);
it("duplicate check through an alias: an active 'Product Designer' at Northwind and a new add for 'Northwind Labs' / 'Product Designer' returns duplicate, and the stored dedupe_hash uses the resolved name", ...);
it("addJob with a typed company that is an alias attaches to the merged company and warns about the active duplicate", ...);
it("another user's alias never matches", ...);
// tests/integration/feed-sources.test.ts
it("trackCompany by an alias name: with company Northwind holding alias 'Northwind Labs', tracking { name: 'Northwind Labs', link } tracks Northwind, inserts no company, and feed_source.company_id is Northwind's id", ...);
it("trackCompany by a new name still inserts one company with tracked false before the source", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/companies-match.test.ts tests/integration/pipeline-create.test.ts tests/integration/intake-add-job.test.ts tests/integration/feed-sources.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

In `createOpportunity`, replace `tx.company.findByNameKey(key)` with `resolveCompany(tx, input.companyName)`, create only on `null`, then compute `dedupeHash({ companyName: company.name, ... })` and the `findActiveDuplicate` call with the resolved `company.name`. `findActiveDuplicate(s, parts)` resolves `parts.companyName` first and hashes with the canonical name when it matches. In `trackCompany`, replace the name lookup with `(await resolveCompany(tx, name))?.company ?? null`; the rest of the function is unchanged (Feed stays the only writer of `feed_source` and `tracked`). `lib/import/applications.ts` keeps its own `findByNameKey` (the import is a one-time script; left out on purpose, recorded in the README).

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit tests/integration && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/companies lib/pipeline tests
git commit -m "feat(companies): match a company by name, then by alias"
```

**Acceptance:**
- Spec 5.7 Matching paragraph ("name_key, then alias ... then creates one when neither matches"), 8 ("intake and Feed matching an alias"): intake and Track by name are this task, Feed's aggregator half is the last step of Task 49 (Feed Milestone 19).
- Needs Nick item 5: Track by an alias name tracks the owning company.

---

### Task 46: `lib/companies/edit.ts`: edit, rename, aliases

**Files:**
- Create: `lib/companies/edit.ts`
- Modify: `lib/pipeline/details.ts` (remove `updateCompanyDetails` and `updateCompanyDetailsSchema`; they move), `app/(app)/jobs/[slug]/actions.ts` (`updateCompanyDetailsAction` becomes `updateCompanyAction`, same file), `components/job/edit-company-dialog.tsx` (gains the name field; calls the renamed action), `lib/db/scoped/company.ts` (`deleteById`), `lib/db/scoped/opportunity.ts` (`listByCompany`)
- Test: `tests/unit/company-edit-schema.test.ts`, `tests/integration/company-edit.test.ts`, `tests/integration/pipeline-details.test.ts` (company cases move to the new test), `tests/unit/details-schema.test.ts`, `tests/integration/scoped-isolation.test.ts`

**Interfaces:**
- Consumes: `nameKeyTakenBy` (Task 45), `companyNameKey`, `dedupeHash`, `Scoped.companyAlias`, `Scoped.opportunity.listByCompany(companyId): Promise<OpportunityRow[]>` (new here).
- Produces:

```ts
export const updateCompanySchema: z.ZodType<UpdateCompanyInput>; // name?, domain?, careersUrl?, size?, industry?, hq?, notesMd?, atsKind?, atsOrg?, atsRegion? ("us" | "eu", ATS_REGIONS; the column is not null with default "us", so it is never cleared), each nullable except name and atsRegion
export type UpdateCompanyResult =
  | { ok: true; data: { renamed: boolean; aliasAdded: boolean; rehashed: number } }
  | { ok: false; code: "name_taken"; message: string; other: { id: string; name: string } }
  | { ok: false; code: "not_found" | "invalid" | "link_locked"; message: string };
export async function updateCompany(s: Scoped, companyId: string, input: UpdateCompanyInput): Promise<UpdateCompanyResult>;
export async function removeAlias(s: Scoped, companyId: string, aliasId: string): Promise<Result<null, "not_found">>;
```

- [ ] **Step 1: Write the failing tests**

```ts
it("every existing company-details case still passes through updateCompany (blank clears, bad careers link rejected, unknown company not_found)", ...);
it("rename: the name and name_key change, the old name becomes an alias with source 'rename', every job at the company gets a fresh dedupe_hash, slugs never change", ...);
it("a capitalization fix ('NORTHWIND' to 'Northwind') keeps the key, adds no alias and rehashes nothing", ...);
it("renaming to a name whose key belongs to another company returns name_taken with that company's id and name and writes nothing", ...);
it("renaming to a name whose key is another company's alias returns name_taken with the owning company", ...);
it("renaming to a key that is this company's own alias removes that alias and does not add one for the old name twice", ...);
it("an alias with the old key is added in the same transaction as the rename (rollback on a thrown error leaves the old name)", ...);
it("tracked company: changing careersUrl, atsKind, atsOrg or atsRegion returns link_locked 'Change the link from the tracking line.'; resending the same values is allowed; tracked itself never changes here", ...);
it("untracked company: careers link, ats kind, org and region are editable", ...);
it("'Northwind Inc' to 'Northwind' shares the key 'northwind' (legal suffix folds), so it saves as a capitalization-style rename: no alias, no rehash, no name_taken against itself", ...); // Review Focus 3
it("removeAlias deletes only that company's alias; another company's alias id is not_found", ...);
it("another user's company is not_found", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/company-edit-schema.test.ts tests/integration/company-edit.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

One `s.transaction`: lock the company row, read key owners through `nameKeyTakenBy`, write name, key, alias, rehash (`dedupeHash` with the new name for every row of `listByCompany`). `tracked` is read from the row only to lock the link fields; nothing here writes it (Feed's `lib/feed/sources.ts` owns `tracked`, and `updateCompanyLink` there changes the link of a tracked company). Today the schema is `updateCompanyDetailsSchema` (`lib/pipeline/details.ts:60`), the action `updateCompanyDetailsAction` (`app/(app)/jobs/[slug]/actions.ts`) and the dialog `EditCompanyDialogTrigger` (`components/job/edit-company-dialog.tsx`). Delete the old pipeline exports in the same commit, update the job page action and dialog imports, and move the company cases of `tests/integration/pipeline-details.test.ts` and `tests/unit/details-schema.test.ts` rather than deleting them.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit tests/integration && pnpm typecheck && pnpm lint`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib app components tests
git commit -m "feat(companies): edit and rename a company, keep the old name as an alias"
```

**Acceptance:**
- Spec 5.7 first two paragraphs (editable fields, tracked link fields read-only, `name_taken` with that company, alias on rename, capitalization case, own-alias removal, fresh `dedupe_hash`, slugs unchanged), spec 3 (`lib/companies` is the writer of company rows and aliases; `updateCompanyDetails` moved).
- `git grep updateCompanyDetails` finds nothing outside git history.

---

### Task 47: The merge planner

**Files:**
- Create: `lib/companies/merge-plan.ts`
- Test: `tests/unit/merge-plan.test.ts`

**Interfaces:**
- Consumes: row types from `lib/db/scoped` (`CompanyRow`, `PersonRow`, `CompanyAliasRow`, `OpportunityRow`, `ArtifactMeta`), `companyNameKey`.
- Produces:

```ts
export type FeedFacts = { sourceHasSource: boolean; targetHasSource: boolean; itemsToMove: number }; // counts only; the port fills it
export type MergePlanInput = {
  source: CompanyRow; target: CompanyRow;
  sourceJobs: Pick<OpportunityRow, "id" | "slug" | "roleTitle" | "location">[];
  sourcePeople: PersonRow[]; targetPeople: PersonRow[];
  sourceDocuments: { key: string }[]; targetDocumentKeys: string[];
  sourceAliases: CompanyAliasRow[]; targetAliasKeys: string[];
  feed: FeedFacts;
};
export type PersonCombine = { sourcePersonId: string; targetPersonId: string; fill: { title?: string; linkedinUrl?: string; email?: string }; notesAppend: string | null };
export type MergePlan = {
  jobIds: string[];
  peopleMoves: string[];                    // source person ids that move as they are
  peopleCombines: PersonCombine[];
  documentMoves: { key: string; toKey: string }[]; // toKey equals key when it does not collide
  fields: Partial<Pick<CompanyRow, "domain" | "careersUrl" | "size" | "industry" | "hq" | "atsKind" | "atsOrg" | "atsRegion" | "notesMd">>; // values for the target; atsKind, atsOrg and atsRegion move as one unit
  aliasesToAdd: { name: string; nameKey: string }[];
  feed: "none" | "move_source" | "keep_target_source";
  preview: { jobs: number; people: number; combined: number; documents: number; renamed: { from: string; to: string }[]; sentence: string };
};
export function planMerge(input: MergePlanInput): MergePlan;
export function previewSentence(p: { targetName: string; sourceName: string; jobs: number; people: number; combined: number; documents: number; renamed: { from: string; to: string }[]; feedItems: number }): string;
export function renameKey(base: string, taken: ReadonlySet<string>): string; // "<base>-2", first free number, base cut so the key stays within 100 characters
```

- [ ] **Step 1: Write the failing tests**

```ts
it("people: same name after case folding and whitespace collapse with equal or one-empty LinkedIn and email combines; a conflicting LinkedIn or email does not combine and the person moves as is", ...);
it("a combine fills the target's empty title, LinkedIn and email, appends the source notes after a blank line, and never overwrites a non-empty target field", ...);
it("two source people matching one target person both combine into it", ...);
it("documents: a key the target lacks moves with its own key; a colliding key moves as '<key>-2', then '-3' when '-2' is taken (by the target or by an earlier move)", ...);
it("renameKey cuts a 99 character base so the result is at most 100 characters", ...);
it("fields: the target's non-empty values stay, empty ones take the source's, notes append under 'From Northwind Labs:' (and when the target has none the notes become 'From Northwind Labs:' plus the source notes)", ...);
it("ATS kind, org and region come from the target when its kind is set, and as one unit from the source when it is not", ...);
it("aliases: the source name and each of its aliases are added; one whose key equals the target's own name key or an alias the target already has is skipped", ...);
it("feed cases: only the source tracked is 'move_source'; both is 'keep_target_source'; the target only or neither is 'none'", ...);
it("previewSentence for 3 jobs, 4 people with 1 combined, 2 documents with 1 renamed: 'Moves 3 jobs, 4 people (1 matches someone already at Northwind and is combined) and 2 research documents (1 renamed research-2). Northwind Labs becomes an alias.'", ...);
it("previewSentence with nothing to combine or rename drops both parentheticals; singular forms '1 job', '1 person', '1 research document'; with nothing at all it reads 'Moves nothing. Northwind Labs becomes an alias.'; with feed items it appends ' Its 12 tracked roles move too.'", ...);
it("the planner is pure: calling it twice with the same input gives equal results and mutates nothing", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/merge-plan.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

A "combined" person counts in the "people" total (the spec's sentence: "4 people (1 matches ...)"). The same function feeds the preview and the write (Task 48), so the dialog and the transaction cannot disagree.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit/merge-plan.test.ts && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/companies tests
git commit -m "feat(companies): the merge planner and its preview sentence"
```

**Acceptance:**
- Spec 5.7 Merge: preview sentence word for word, people rule, document key rule with the 100 character cut, field rule, alias rule, the three feed source cases (spec 11 item 11), spec 8 ("the merge planner").

---

### Task 48: `mergeCompanies`: one transaction, events, and the foreign key test

**Files:**
- Create: `lib/companies/merge.ts`, `lib/companies/merge-log.ts`
- Modify: `lib/db/scoped/opportunity.ts` (`lockAllForCompany(companyId)`), `lib/db/scoped/person.ts` (`deleteById`), `lib/db/scoped/opportunity-person.ts` (`listForPersonIds`, `countForPerson`), `lib/db/scoped/artifact.ts` (`moveCompanyDocument(fromCompanyId, key, toCompanyId, toKey)`, `listCompanyKeys` through the existing `listKeys`), `lib/db/scoped/company.ts` (`deleteById` from Task 46)
- Test: `tests/integration/company-merge.test.ts`, `tests/integration/company-merge-fk.test.ts`, `tests/integration/scoped-isolation.test.ts`

A text column that names a company document by key (for example a later cycle's `artifact_key` copy) is not a foreign key, so the test below cannot see it. The test file carries a comment saying so, and a later cycle that adds such a column adds its handling to `merge.ts` in its own plan.

**Interfaces:**
- Consumes: `planMerge`, `MergePlan`, `FeedFacts` (Task 47), `Scoped.companyAlias.reassign`, `tx.event.insert`, `dedupeHash`.
- Produces:

```ts
export interface FeedMergePort {
  inspect(tx: Scoped, sourceId: string, targetId: string): Promise<FeedFacts>;
  apply(tx: Scoped, plan: MergePlan["feed"], ids: { sourceId: string; targetId: string }): Promise<{ movedItems: number }>;
}
export const NO_FEED: FeedMergePort; // every company has no feed rows; the default only between Tasks 48 and 49, and in tests
export type MergeCounts = { jobs: number; people: number; combinedPeople: number; documents: number; feedItems: number };
export const MERGE_HANDLED_REFERENCES: readonly string[]; // "table.column" of every foreign key to company this file handles: opportunity.company_id, person.company_id, artifact.company_id, company_alias.company_id
export async function previewMerge(s: Scoped, ids: { sourceId: string; targetId: string }, port?: FeedMergePort): Promise<Result<{ sentence: string; counts: MergeCounts; targetName: string; sourceName: string }, "not_found" | "same_company">>;
export async function mergeCompanies(s: Scoped, ids: { sourceId: string; targetId: string }, options?: { port?: FeedMergePort; now?: Date; requestId?: string }): Promise<Result<{ counts: MergeCounts; renamed: { from: string; to: string }[]; targetId: string }, "not_found" | "same_company">>;
```

- [ ] **Step 1: Write the failing tests**

```ts
it("moves every job to the target, recomputes dedupe_hash with the target's name, and writes one company_merged event per moved job with meta { fromCompanyId, fromName, toCompanyId, toName, counts, renamedKeys } shown on its timeline", ...);
it("a job's slug and stage state do not change", ...);
it("people: unmatched people move; a matching person is combined (fields filled, notes appended after a blank line, job links repointed, where both were linked to one job the target's link and role stay) and the source person row is deleted", ...);
it("documents: a key the target lacks moves with every version; a colliding key moves as research-2 with all its versions and titles unchanged; the renames are in the event meta", ...);
it("fields and notes follow the planner; ATS fields follow the planner", ...);
it("aliases: the source's name and aliases become the target's with source 'merge' and merged_company_id set to the source id; the source row is deleted last", ...);
it("previewMerge returns the sentence the write then matches: counts equal the write's counts", ...);
it("lock order: the source's opportunities by id, then both company rows by id; a concurrent push to a source job waits and then sees the job on the target (run two transactions with a barrier)", ...);
it("one failure rolls everything back: a port that throws leaves both companies, their jobs, people, documents and aliases untouched", ...);
it("same company id returns same_company; a source or target that vanished returns not_found and changes nothing; another user's id is not_found", ...);
it("a [merge] log line holds company ids and counts and no names", ...);
it("FK test: every foreign key that references company, listed from information_schema.table_constraints, key_column_usage and constraint_column_usage (column other than user_id), is in MERGE_HANDLED_REFERENCES or in AWAITING_FEED_PORT", ...);
it("fk test reads single-column keys: feed_item.company_id (a plain references(() => company.id) with on delete set null, no composite name) is listed, next to the composite opportunity_company_fk, person_company_fk, artifact_company_fk and feed_source_company_fk", ...); // Review Focus 1
it("double combine onto one job: two source people both matching target person T, one of them linked to job J where T is also linked, leave exactly one opportunity_person row for (J, T) with T's role, and both source rows deleted", ...); // Review Focus 4
```

On this base the Feed tables exist, so the FK test sees `feed_source.company_id` and `feed_item.company_id` before Task 49 handles them. The test file declares `const AWAITING_FEED_PORT = ["feed_source.company_id", "feed_item.company_id"]` with a comment "removed by Task 49", so Task 48 commits green and Task 49 replaces it with `FEED_HANDLED_REFERENCES`. Between the two tasks the default port is `NO_FEED`, which is wrong for a tracked company; no UI calls `mergeCompanies` before Task 54, and Task 49 must land before Task 54.

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/company-merge.test.ts tests/integration/company-merge-fk.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Inside `s.transaction`: `lockAllForCompany(source.id)` (rows `for update` ordered by id), then `lockById` for the two company rows in ascending id order, re-read both (a vanished one is `not_found`), `port.inspect`, `planMerge`, then write jobs, people, documents, feed (`port.apply`), fields, aliases, and `companyDelete` last. The event is written per job with the same `occurredAt`. A failure anywhere throws and the transaction rolls back. Previews call the same load and `planMerge` without writing. The FK test builds its expected set from `MERGE_HANDLED_REFERENCES` and `AWAITING_FEED_PORT` (Task 49: `FEED_HANDLED_REFERENCES`), so a table that a later cycle adds fails this test until merge handles it. On the base the query must return exactly six references: `opportunity.company_id`, `person.company_id`, `artifact.company_id`, `company_alias.company_id` (Task 44), `feed_source.company_id`, `feed_item.company_id`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/integration tests/unit && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib tests
git commit -m "feat(companies): merge two companies in one transaction"
```

**Acceptance:**
- Spec 5.7 Merge bullets (jobs and events, people, documents, fields, aliases, source deleted last, lock order), spec 5.7 last paragraph (the foreign key test, no undo), 6 (a merge whose source or target vanished returns `not_found` and changes nothing), 6 Logs (`[merge]`), 8 (merge moving jobs, people, documents with an event per job, plus the foreign key test).

---

### Task 49: The Feed side of a merge

**Not blocked on this base:** Feed Milestones 16 and 17 are on `build/research-m23`. Only the aggregator line at the end (Feed Milestone 19) waits. Land this task before Task 54 (see Task 48).

**Files:**
- Create: `lib/companies/merge-feed.ts`
- Modify: `lib/feed/sources.ts` (add `moveSourceToCompany`), `lib/feed/items.ts` (add `moveItemsToCompany` and `moveKeptItemsToSource`), `lib/db/scoped/feed-item.ts` and `lib/db/scoped/feed-source.ts` (the scoped writes those functions need), `lib/companies/merge.ts` (`options.port ?? feedMergePort`), `tests/integration/company-merge-fk.test.ts` (`AWAITING_FEED_PORT` replaced by `FEED_HANDLED_REFERENCES`)
- Last step only, **blocked on** Feed Milestone 19: the function that matches an aggregator item's company by name calls `resolveCompany`. Find it with `grep -rn "findByNameKey" lib/feed`; on the base the only hit is `trackCompany` (already changed in Task 45), so skip the step when nothing else is found.
- Test: `tests/integration/company-merge-feed.test.ts`

**Interfaces:**
- Consumes, as they are on the base: `Scoped.feedSource.getByCompanyId(companyId)`, `Scoped.feedItem.listBySource(sourceId)`, `Scoped.feedItem.getBySourceExternal(sourceId, externalId)`, `Scoped.feedItem.update(id, values)`, `stopTracking(s, companyId): Promise<Result<{ removedItems: number }, "not_found">>` in `lib/feed/sources.ts` (it removes a company's source with its items and scan runs; call it on the source company after the kept items moved).
- Produces:

```ts
// merge-feed.ts
export const FEED_HANDLED_REFERENCES = ["feed_source.company_id", "feed_item.company_id"] as const;
export const feedMergePort: FeedMergePort;
// lib/feed/sources.ts
export async function moveSourceToCompany(s: Scoped, sourceId: string, toCompanyId: string): Promise<void>; // sets feed_source.company_id and the target's tracked = true
// lib/feed/items.ts
export async function moveItemsToCompany(s: Scoped, fromCompanyId: string, toCompanyId: string): Promise<number>; // feed_item.company_id only
export async function moveKeptItemsToSource(s: Scoped, fromSourceId: string, toSourceId: string, toCompanyId: string): Promise<number>; // saved and dismissed items whose external id the target source lacks
```

- [ ] **Step 1: Write the failing tests**

```ts
it("only the source company has a feed_source: it moves to the target, which becomes tracked, and every feed_item.company_id moves to the target", ...);
it("both have a feed_source: the target's stays; the source's 'saved' and 'dismissed' items move to it unless an item with the same external id is already there; the source's source is removed with its other items and scan runs", ...);
it("only the target has a source: nothing moves except items whose company_id was the source's (none), and the target stays tracked", ...);
it("neither has one: apply returns movedItems 0 and writes nothing", ...);
it("inspect counts the items that will move so previewMerge says 'Its 12 tracked roles move too.'", ...);
it("the writes go through lib/feed/sources.ts and lib/feed/items.ts (a spy on each), never through direct table writes in lib/companies", ...);
it("the foreign key test from Task 48 passes with AWAITING_FEED_PORT removed", ...);
it("both tracked and sharing an external id: the source's saved item with external id 'gh-123' is not moved because the target's source already has 'gh-123'; no unique violation on feed_item_source_external_unique; the target's copy keeps its state", ...); // Review Focus 5
it("the source company is untracked afterwards only because its row is deleted; the target's tracked is true in the move_source case", ...);
it("an aggregator item whose company name is a merged company's old name gets company_id of the merged company (Feed milestone 19 only)", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/company-merge-feed.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`inspect` reads counts through the Feed scoped helpers; `apply` branches on the plan's `feed` value: `move_source` calls `moveSourceToCompany` then `moveItemsToCompany`; `keep_target_source` calls `moveKeptItemsToSource`, then `stopTracking(tx, sourceId)` on the source company, then `moveItemsToCompany` for any item left with the source company id; `none` calls `moveItemsToCompany` only. Every write sits in the merge transaction (`tx`). Feed's `stopTracking` opens its own `s.transaction`; check that a nested call on `tx` reuses it (read `lib/db/scoped/index.ts`), and if it does not, add a `stopTrackingInScope(tx, companyId)` beside it the way Milestone 22 split `saveEditInScope` out of `saveArtifactEdit`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/integration tests/unit && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib tests
git commit -m "feat(companies): move feed sources and roles in a company merge"
```

**Acceptance:**
- Spec 5.7 Merge, Feed bullet (the three cases, writes through `lib/feed/sources.ts` and `lib/feed/items.ts`), spec 11 item 11.

---

### Task 50: Company-only document edit and paste

**Files:**
- Create: `lib/artifacts/company.ts`
- Modify: `lib/artifacts/upsert.ts` (`applyUpserts` context type; today it reads `context.opportunity.companyId` at lines 35, 110 and 129), and the three existing callers, which pass the new context shape: `lib/artifacts/paste.ts:83`, `upsertArtifacts` in `lib/artifacts/upsert.ts:230`, and Hosted's `lib/generate/run.ts:141`
- Test: `tests/integration/artifact-company.test.ts`, `tests/integration/artifact-upsert.test.ts`, `tests/integration/artifact-paste.test.ts`, the existing generation tests under `tests/integration` (`grep -ln "startGeneration\|runGeneration" tests/integration`)

**Interfaces:**
- Consumes: `saveEditInScope(tx, scopeRef, key, bodyMd, baseVersion, now): Promise<Result<EditOutcome, EditError>>` (`lib/artifacts/edit.ts`, Milestone 22 Task 27; its comment already names the company-only caller), `planUpsert`, `applyUpserts`, `keyFromTitle`, `uniqueSlug` (`lib/pipeline/slug.ts`), `kindInfo(kind).companyWide`, `tx.company.lockById`.
- Produces:

```ts
// upsert.ts
export type UpsertContext = { opportunity: { id: string } | null; companyId: string; stages: StageRow[] }; // opportunity is null for a company-only write, which accepts company scope only
// company.ts
export const COMPANY_KINDS = ["research", "fit_brief", "people_notes"] as const;
export async function saveCompanyArtifactEdit(s: Scoped, companyId: string, key: string, bodyMd: string, baseVersion: number, now?: Date): Promise<Result<EditOutcome, "not_found" | "artifact_not_found" | "invalid">>; // locks the company row only
export type CompanyPasteInput = { target: { mode: "new" } | { mode: "version"; key: string }; title: string; kind: (typeof COMPANY_KINDS)[number]; bodyMd: string };
export async function pasteCompanyArtifact(s: Scoped, companyId: string, input: CompanyPasteInput, now?: Date): Promise<Result<UpsertResult & { title: string }, "not_found" | "artifact_not_found" | "invalid">>;
```

- [ ] **Step 1: Write the failing tests**

```ts
it("saveCompanyArtifactEdit edits a company document in place, sets the base on its first edit, forks nothing for an unsent document, and locks only the company row (spy: company lockById called, opportunity lockById never)", ...);
it("an edit with a stale baseVersion forks a new version exactly as saveArtifactEdit does", ...);
it("pasteCompanyArtifact new: key from the title, unique among the company's keys, scope company, origin pasted, version 1", ...);
it("pasteCompanyArtifact version: adds version 2 with origin pasted; an identical body is unchanged", ...);
it("a kind outside research, fit_brief and people_notes returns invalid 'Only research, fit briefs and people notes can live on a company.'", ...);
it("a paste never writes an artifact_pushed event (origin pasted) and needs no opportunity", ...);
it("every existing applyUpserts, pasteArtifact and generation test passes with the new context shape", ...);
it("COMPANY_KINDS equals the kinds with companyWide true in lib/artifacts/kinds.ts", ...);
it("another user's company is not_found", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/artifact-company.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Replace `context.opportunity.companyId` with `context.companyId` throughout `applyUpserts`; with `opportunity === null` a job-scoped input is a programming error, so assert with a thrown `Error`, because the company-only wrappers have already refused other kinds. The event insert for `pushed` and `generated` stays guarded on a non-null opportunity. Existing callers pass `{ opportunity, companyId: opportunity.companyId, stages }`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/integration tests/unit && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/artifacts tests
git commit -m "feat(artifacts): edit and paste company documents without a job"
```

**Acceptance:**
- Spec 5.6 item 5 ("company-only entry points for edit and paste that reuse `planUpsert` ... lock only the company row, and offer only the three company-wide kinds"), spec 3 (`lib/artifacts` keeps every artifact write).

---

### Task 51: People at company level

**Files:**
- Modify: `lib/people/index.ts` (`addPersonToCompany`, `updateCompanyPerson`, `removeCompanyPerson`), `lib/db/scoped/person.ts` (`deleteById`, already added in Task 48), `lib/db/scoped/opportunity-person.ts` (`countForPerson`, added in Task 48)
- Test: `tests/integration/people.test.ts`, `tests/unit/person-schema.test.ts`

**Interfaces:**
- Consumes: `personInputSchema` (exists), `Scoped.person`, `Scoped.opportunityPerson`.
- Produces:

```ts
export const companyPersonInputSchema: z.ZodType<CompanyPersonInput>; // personInputSchema without role and stageId
export type CompanyPersonInput = { name: string; title?: string | null; linkedinUrl?: string | null; email?: string | null; notesMd?: string | null };
export async function addPersonToCompany(s: Scoped, companyId: string, input: CompanyPersonInput): Promise<Result<{ personId: string }, "not_found" | "invalid">>;
export async function updateCompanyPerson(s: Scoped, companyId: string, personId: string, input: CompanyPersonInput): Promise<Result<null, "not_found" | "invalid">>;
export async function removeCompanyPerson(s: Scoped, companyId: string, personId: string): Promise<Result<null, "not_found" | "linked">>; // only a person linked to no job
```

- [ ] **Step 1: Write the failing tests**

```ts
it("addPersonToCompany creates a person with no job link", ...);
it("updateCompanyPerson changes name, title, links and notes of any person at the company, linked or not, and leaves their job links untouched", ...);
it("removeCompanyPerson deletes an unlinked person; a person linked to a job returns linked 'Unlink this person from the job on its People tab first.' and deletes nothing", ...);
it("a person of another company or another user is not_found", ...);
it("the job-level functions (addPersonToOpportunity, updateLinkedPerson, unlinkPerson) behave exactly as before", ...);
it("an invalid email or LinkedIn link returns invalid with the schema's message", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/people.test.ts tests/unit/person-schema.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Writes go through `lib/people` only (spec 5.6 item 6). `removeCompanyPerson` counts links through `opportunityPerson.countForPerson` before deleting.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/integration tests/unit && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib tests
git commit -m "feat(people): add, edit and remove people at company level"
```

**Acceptance:**
- Spec 5.6 item 6 (Add person with no job, Edit, Remove only for a person linked to no job; a linked person is unlinked from the job's People tab first).

---

### Task 52: The company page loader, and open roles from Feed

**Not blocked on this base:** Feed's tables and `Scoped.feedItem` exist.

**Files:**
- Create: `lib/companies/page.ts`, `lib/companies/open-roles.ts`
- Modify: `lib/companies/overview.ts` (`CompanyOverviewDoc` loses `jobSlug`; the `linkJob` rule at lines 75 to 80 goes), `lib/companies/load.ts`, `lib/compare/links.ts` (`documentHrefForCompany` returns `/companies/<id>?doc=<key>` and no longer reads jobs; its comment says Milestone 24 makes exactly this change; `backHrefFromCompareUrl` returns the same link for a company compare URL), `lib/db/scoped/feed-item.ts` (`listForCompany(companyId)`, if no existing query returns a company's items with `duplicate_of_id` null)
- Test: `tests/integration/company-page.test.ts`, `tests/integration/company-open-roles.test.ts`, `tests/unit/companies-overview.test.ts`, `tests/unit/compare-links.test.ts`

**Interfaces:**
- Consumes: `Scoped.company.getById`, `Scoped.companyAlias.listForCompany`, `Scoped.opportunity.listByCompany`, `Scoped.stage.listAll`, `Scoped.event.lastOccurredByOpportunity(): Promise<Map<string, Date>>`, `Scoped.artifact.listLatestForCompany(companyId): Promise<ArtifactMeta[]>`, `Scoped.person.listForCompany(companyId)`, `Scoped.opportunityPerson.listForPersonIds`, `Scoped.feedItem` (rows typed `FeedItemRow`, states from `FEED_ITEM_STATES` in `lib/feed/values.ts`), `Scoped.feedSource.getByCompanyId`, `CLOSED_REASON_LABELS` (`lib/pipeline/labels.ts`).
- Produces:

```ts
export type CompanyJobRow = { slug: string; roleTitle: string; status: "active" | "closed"; stageLabel: string; addedAt: Date; appliedAt: Date | null; lastActivityAt: Date | null };
export type CompanyPerson = { person: PersonRow; jobs: { slug: string; roleTitle: string; role: PersonRole }[] };
export type CompanyPageData = { company: CompanyRow; aliases: CompanyAliasRow[]; jobs: CompanyJobRow[]; documents: ArtifactMeta[]; people: CompanyPerson[] };
export async function loadCompanyPage(s: Scoped, companyId: string): Promise<CompanyPageData | null>; // null for an unknown id or another user's
// open-roles.ts
export type OpenRole = { id: string; roleTitle: string; location: string | null; url: string; firstSeenAt: Date; state: "new" | "seen" };
export type RoleHistoryRow = { id: string; roleTitle: string; firstSeenAt: Date; goneAt: Date | null; state: "new" | "seen" | "saved" | "dismissed" | "expired"; jobSlug: string | null };
export async function loadOpenRoles(s: Scoped, companyId: string): Promise<{ open: OpenRole[]; history: RoleHistoryRow[]; tracked: boolean }>;
```

- [ ] **Step 1: Write the failing tests**

```ts
it("jobs: active ones first by last activity (newest first), then closed ones newest closed first; stageLabel is the stage label or 'Closed · Rejected' (reason label)", ...);
it("appliedAt is the Applied stage's entered_at, null for a job never applied; lastActivityAt is the newest event", ...);
it("people carry one entry per linked job with the job's role title and the person's role", ...);
it("documents are the company's latest versions of research kinds only", ...);
it("an unknown company id and another user's id return null", ...);
it("overview: research links no longer carry a job slug; the Companies list builds its link from the company id", ...);
it("documentHrefForCompany returns /companies/<id>?doc=<key>, also for a company with no job (today it falls back to /companies)", ...);
it("backHrefFromCompareUrl('/companies/<id>/compare', doc=research) returns /companies/<id>?doc=research", ...);
it("open roles: feed items of the company in state new or seen with no gone_at, newest first_seen_at first", ...);
it("role history: every retained item newest first by first_seen_at, with goneAt, state and, for a saved item, its job slug; items with duplicate_of_id set are left out, as everywhere in Feed", ...);
it("an untracked company with no items returns open [] and history [] and tracked false", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/integration/company-page.test.ts tests/integration/company-open-roles.test.ts tests/unit/companies-overview.test.ts tests/unit/compare-links.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Plain scoped reads, no transaction. The loader never fetches over the network. `loadOpenRoles` reads Feed's rows through the scoped helper only (spec 5.6 item 7); it writes nothing. Update `buildCompanyOverviews` and its test, then `loadCompanyOverviews`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit tests/integration && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib tests
git commit -m "feat(companies): load a company page and its open roles"
```

**Acceptance:**
- Spec 5.6 items 4 and 7 (jobs ordering and columns, open roles and role history from Feed), and the retirement of the "pick a job to carry the link" rule in `lib/companies/overview.ts` (spec 5.6 intro).

---

### Task 53: The company page, route and list links

**Files:**
- Create: `app/(app)/companies/[id]/page.tsx`, `components/company/company-header.tsx`, `components/company/company-facts.tsx`, `components/company/notes-editor.tsx`, `components/company/company-jobs.tsx`, `components/company/company-research.tsx`, `components/company/company-people.tsx`, `components/company/person-dialog.tsx`
- Modify: `app/(app)/companies/page.tsx` (each name links to `/companies/<id>`, research links to `/companies/<id>?doc=<key>`; keep its `maxDuration = 60`, its `TrackCompanyDialog` and `TrackingLine` exactly as they are), `components/job/job-header.tsx` is unchanged
- Leave alone: `app/(app)/companies/[id]/compare/` and `app/(app)/companies/[id]/carry-actions.ts` (Milestones 21 and 22) already live in the folder this task adds `page.tsx` to; `app/(app)/companies/actions.ts` holds Feed's list-level actions (`trackCompanyAction`, `editLinkAction`, `checkNowAction`, `stopTrackingAction`) and stays where it is.
- Test: `tests/unit/company-page-sections.test.tsx`, `tests/unit/companies-list.test.tsx` (both new; no Companies list component test exists on the base)

Read `node_modules/next/dist/docs/` on dynamic route `params` and `searchParams` (both are promises in this Next.js) before writing the page.

**Interfaces:**
- Consumes: `loadCompanyPage` (Task 52), `getDocument` (`lib/artifacts/read.ts`), `DocumentList` (`components/job/document-list.tsx`), `DocumentView` (`components/job/document-view.tsx`), `PasteDialogTrigger` (`components/job/paste-dialog.tsx`; a company variant: add a `scope` prop or create `components/company/company-paste-dialog.tsx` that calls `pasteCompanyArtifact`), the registry's `detail-view-shell`, `section-header`, `field-row`, `table-view`, `empty-state` (`components/super-ai/`), `CompareVersionsLink` (`components/compare/compare-links.tsx`), `CarryBanner` (`components/compare/carry-banner.tsx`, with `carryCompanyEditsAction` from `app/(app)/companies/[id]/carry-actions.ts`), `RefreshDialogTrigger` with `target: { companyId }` (`components/research/refresh-dialog.tsx`; `RefreshTarget` in `lib/research/target.ts` already accepts it), the what's-new panel (`components/research/whats-new-panel.tsx`), `LocalTime` (`components/local-time.tsx`).
- Produces: the page and its section components; `?doc=<key>` selects the research document; the sections in this order: header, facts, notes, jobs, research, people, open roles (Task 55 fills the last).

- [ ] **Step 1: Write the failing tests**

```ts
it("an unknown id and another user's id render the 404 page; the page calls requireUser()", ...);
it("sections appear in order: header, facts, notes, jobs, research, people; open roles joins in Task 55", ...);
it("the header shows the name, the domain as a link 'https://' plus the domain, the careers link, an ATS chip like 'Greenhouse · northwind', and 'Also known as Northwind Labs' for aliases", ...);
it("facts are field rows for size, industry and HQ; notes render through the sanitized Markdown component and edit in place with Write and Preview", ...);
it("jobs: each row has role, stage label or 'Closed · Rejected', added date, applied date and last activity, and links to the job; times through LocalTime", ...);
it("research: the document list, version picker, 'Compare versions' (two or more versions), Refresh, edit and 'Paste markdown' work on company documents and offer only the three company kinds", ...);
it("research: a company document pushed after an in-app edit shows the carry banner, and a refreshed research document shows the what's-new panel, the same components the Research tab uses", ...);
it("?doc=<key> selects that document; an unknown key falls back to the first document with no error", ...);
it("people: title, LinkedIn and a chip per linked job showing the role; Add person; Edit; Remove only for a person linked to no job", ...);
it("at phone width the sections stack in the same order and jobs become two-line rows (class assertions for the 'md' breakpoints)", ...);
it("the Companies list links each name to /companies/<id> and each research document to /companies/<id>?doc=<key>", ...);
it("only semantic tokens (pnpm check:tokens)", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/company-page-sections.test.tsx tests/unit/companies-list.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

Server component page with `requireUser()`, `scopedFor(user.id)`, `loadCompanyPage`, `notFound()`. Registry components are read in place before use (their props are in `components/super-ai/`); dialogs use the installed `base-nova` primitives. The menu in the header ("Edit company", "Merge into another company") opens the dialogs of Task 54; this task renders the menu with the two items wired in Task 54. Notes editing calls `updateCompany` with `notesMd` through an action added in Task 54. Company documents' Compare route is Milestone 21's `/companies/[id]/compare`.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit && pnpm typecheck && pnpm lint && pnpm build`
Expected: PASS, and the build lists `/companies/[id]`.

- [ ] **Step 5: Commit**

```bash
git add app components tests
git commit -m "feat(companies): the company page"
```

**Acceptance:**
- Spec 5.6 items 1 (without the Feed tracking line), 2, 3, 4, 5 and 6 and the phone paragraph, spec 7 (`requireUser()` and a scoped lookup; unknown or another user's id is 404), spec 10 (registry components named there).

---

### Task 54: Edit, rename and merge dialogs and the company actions

**Files:**
- Create: `app/(app)/companies/[id]/actions.ts`, `components/company/edit-company-dialog.tsx`, `components/company/merge-dialog.tsx`, `components/company/alias-list.tsx`
- Modify: `components/job/edit-company-dialog.tsx` (shares the form fields; on `name_taken` offers a link to `/companies/<id>?merge=<otherId>`), `components/company/company-header.tsx` (menu wiring), `app/(app)/companies/[id]/page.tsx` (`?merge=<id>` opens the merge dialog preselected)
- Test: `tests/unit/edit-company-dialog.test.tsx`, `tests/unit/merge-dialog.test.tsx`, `tests/integration/company-actions.test.ts`

**Interfaces:**
- Consumes: `updateCompany`, `removeAlias` (Task 46), `previewMerge`, `mergeCompanies` (Task 48, with `feedMergePort` as the default port from Task 49), `pasteCompanyArtifact`, `saveCompanyArtifactEdit` (Task 50), `addPersonToCompany`, `updateCompanyPerson`, `removeCompanyPerson` (Task 51), `matchAtsBoardUrl(raw): AtsBoardRef | null` (`lib/intake/ats/match.ts`), `FormState` and `FormStateWith<T>` (`lib/forms/state.ts`), `s.opportunity.listSlugsForCompany(companyId)` for revalidation (the pattern in `app/(app)/research-actions.ts`).
- Precondition: Task 49 has landed (`grep -n "feedMergePort" lib/companies/merge.ts` prints a line). Without it a merge from the dialog would run with `NO_FEED` and leave a tracked company's feed rows behind.
- Produces:

```ts
export async function updateCompanyAction(companyId: string, _prev: FormState, formData: FormData): Promise<FormState & { nameTaken?: { id: string; name: string } }>;
export async function previewMergeAction(sourceId: string, targetId: string): Promise<Result<{ sentence: string }, "not_found" | "same_company">>;
export async function mergeCompaniesAction(sourceId: string, targetId: string): Promise<Result<{ targetId: string; targetName: string; sourceName: string }, "not_found" | "same_company">>;
export async function removeAliasAction(companyId: string, aliasId: string): Promise<Result<null, "not_found">>;
// plus thin actions for company document paste and edit and for person add, edit and remove, each calling the lib function and revalidating /companies, /companies/<id> and the jobs at that company; refresh request, cancel and the copied prompt reuse Milestone 23's actions in app/(app)/research-actions.ts with target { companyId }
```

- [ ] **Step 1: Write the failing tests**

```ts
it("the edit dialog covers name, domain, size, industry, HQ and notes; on an untracked company also the careers link and ATS kind and org; on a tracked company those link fields are read-only with the hint 'Change the link from the tracking line.'", ...);
it("pasting a Greenhouse board link into the careers field fills kind, org and region through matchAtsBoardUrl; a LinkedIn link is refused", ...);
it("a rename that collides shows 'Northwind is already a company.' with the buttons 'Merge into Northwind' and a field to pick a different name; nothing is saved", ...);
it("Merge into another company: a combobox of the other companies, then the preview sentence from previewMerge, then 'Merge'; Cancel changes nothing", ...);
it("after a merge the user lands on the target's page with the toast 'Merged Northwind Labs into Northwind.' and the announcement", ...);
it("the alias list shows 'Also known as ...' with a Remove button per alias; Remove confirms by announcing 'Alias removed.'", ...);
it("every action requires a session and scopes through scopedFor(user.id); another user's ids return not_found", ...);
it("the job page's Edit company dialog now has a name field and a collision there links to /companies/<id>?merge=<otherId>", ...);
it("focus returns to a live control after each dialog closes (correctFocusOnceLost)", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/edit-company-dialog.test.tsx tests/unit/merge-dialog.test.tsx tests/integration/company-actions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Forms go through `lib/forms/submit.ts` like the other dialogs; the server actions follow `app/(app)/jobs/[slug]/actions.ts` (parse, `requireUser()`, `scopedFor`, typed state). The company page's Edit link and Stop tracking for a tracked company are Feed's (Task 55).

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit tests/integration && pnpm typecheck && pnpm lint`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app components tests
git commit -m "feat(companies): edit, rename and merge dialogs"
```

**Acceptance:**
- Spec 5.7 (Edit company contents, `name_taken` offering "Merge into Northwind" or a different name, the merge dialog and preview), 5.6 item 1 (menu with Edit company and Merge into another company, aliases with Remove), spec 8 (axe on the merge dialog is checked in Task 56).

---

### Task 55: Open roles, role history and the tracking line on the page

**Not blocked on this base:** Feed Milestones 16 and 17 are on `build/research-m23`.

**Files:**
- Create: `components/company/open-roles.tsx`
- Modify: `app/(app)/companies/[id]/page.tsx` (`export const maxDuration = 60`, as `app/(app)/companies/page.tsx` already has; the open roles section), `components/company/company-header.tsx` (Feed's tracking line or its Track action)
- Test: `tests/unit/company-open-roles.test.tsx`, `tests/integration/company-page-feed.test.ts`

**Interfaces:**
- Consumes, as they are on the base: `loadOpenRoles` (Task 52); `ItemRow` (`components/feed/item-row.tsx`; read its props in place); `TrackingLine({ companyId, companyName, view })` (`components/feed/tracking-line.tsx`) with `view` from `trackingView(...)` (`lib/feed/tracking.ts`); `TrackCompanyDialog` (`components/feed/track-company-dialog.tsx`, used on the Companies list as `<TrackCompanyDialog mode="track" companyId companyName triggerLabel="Track" />`); the existing actions `addToBoardAction(itemId)` and `dismissAction(itemId)` (`app/(app)/feed/actions.ts`, which call `saveFeedItem` and `dismissItem`) and `checkNowAction`, `editLinkAction`, `stopTrackingAction` (`app/(app)/companies/actions.ts`). Reuse these actions; write no new one. Revalidating `/companies/<id>` after them may need one added `revalidatePath` line in each; that is the only change allowed in those files.
- Produces: `OpenRoles(props: { open: OpenRole[]; history: RoleHistoryRow[]; tracked: boolean; companyId: string })`.

- [ ] **Step 1: Write the failing tests**

```ts
it("open roles use Feed's item row with Add to board and Dismiss and the same actions, not new ones", ...);
it("role history lists every retained item newest first with role, first seen, 'Taken down 12 Oct' from gone_at, and its state: Saved (a link to the job), Dismissed, Expired", ...);
it("one line says history covers Feed's 90-day retention", ...);
it("an untracked company with no items shows the Track action and one sentence: 'Tracking checks this company's careers page or job board every few hours and lists new roles on Feed.'", ...);
it("the header shows Feed's tracking line for a tracked company (reader, last check, open and matching roles, health, Check now, Edit link, Stop tracking) and Track for an untracked one", ...);
it("dates through LocalTime; at phone width the roles are two-line rows", ...);
it("Add to board creates a feed job linked to the item and the history row then links to it", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/company-open-roles.test.tsx tests/integration/company-page-feed.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Compose Feed's components; add no feed write. `maxDuration = 60` because "Check now" and Track run a scan inside the action, as on the Companies page (Feed 5.1).

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm vitest run tests/unit tests/integration && pnpm typecheck && pnpm lint && pnpm build`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app components tests
git commit -m "feat(companies): open roles, role history and tracking on the company page"
```

**Acceptance:**
- Spec 5.6 items 1 (tracking line) and 7 (open roles, role history, retention line, untracked sentence), spec 3 (feed item writes stay with `lib/feed/items.ts`).

---

### Task 56: End to end, docs and ship

**Not blocked on this base,** except Step 6 (a preview needs a pushed branch: Needs Nick item 2).

**Files:**
- Create: `tests/e2e/company.spec.ts`
- Modify: `playwright.config.ts` (the three `apply-*` projects today match `/(compare|refresh|refresh-in-app)\.spec\.ts$/`; make it `/(compare|refresh|refresh-in-app|company)\.spec\.ts$/` in all three; `fit-chromium` already depends on them), `README.md` (a "Companies" section: the page, rename, merge, aliases), `docs/design-system.md` ("New application code": `components/company/*` pieces that have no registry match, with reasons), `.env.example` (no new variable; `git diff --exit-code .env.example`)
- Test: the spec above

**Interfaces:**
- Consumes: `login`, `uniqueName`, `addJobAndOpen` (`tests/e2e/session.ts`), `runCli` (`tests/e2e/cli.ts`, push a research document to a company), the paste dialog, `scanForViolations` (`tests/e2e/axe.ts`), `scanOpenOverlay` (`tests/e2e/scan-open.ts`); for tracked roles, the webServer already runs with `FEED_FETCH=fixtures` and `FEED_FIXTURES=tests/fixtures/feed/manifest.json`, whose boards include Greenhouse `northwind` and Lever `northwind`, so two fictional companies can be tracked with `https://boards.greenhouse.io/northwind` and `https://jobs.lever.co/northwind` (read `tests/e2e/feed-scanner.spec.ts` for the exact links it uses, and `tests/e2e/feed.ts` for `makeSourceDue` and `runFeedScan`).
- Shared account: each company name goes through `uniqueName(testInfo, ...)`; the tracked-company limit counts across specs, so stop tracking both companies at the end of the tracked roles test.

- [ ] **Step 1: Write the failing e2e specs**

```ts
test("company page: edit the company, add a person with no job, paste a research document, compare two versions of it", ...);
test("rename a company to a duplicate's name offers the merge; merging shows one page with both companies' jobs, people and research", ...);
test("each moved job's timeline says 'Merged Northwind Labs into Northwind: ...'", ...);
test("a new posting added under the old name lands on the merged company (Add job with company 'Northwind Labs' opens a job whose company page is Northwind)", ...);
test("an active duplicate through the old name is flagged by the add dialog's duplicate warning", ...);
test("tracked roles: both fictional companies tracked by Feed fixtures, after the merge the page lists the target's open roles, the source's saved and dismissed roles, and one tracking line", ...);
test("axe in light and dark on the company page, the edit dialog and the merge dialog; keyboard-only through the merge", ...);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm test:e2e --project=apply-chromium -g "company"`
Expected: FAIL before the page is linked in a clean checkout of the task.

- [ ] **Step 3: Make the specs pass and update the docs**

Chromium and WebKit desktop and the phone project (sections stack at 390 px).

- [ ] **Step 4: Run the full suite**

E2E needs its own Postgres. The Milestone 23 run used a Postgres 17 container on port 5434 with the app on port 3623 (see the M23 section of `docs/superpowers/plans/2026-11-28-status.md` on `build/research-m23`); pick free ports if another session holds those. Check `uptime` first; above 50, rerun a timing failure alone before believing it.

Run: `pnpm typecheck && pnpm lint && pnpm build && pnpm test && pnpm test:e2e --project=first-run --project=apply-chromium --project=apply-webkit --project=apply-phone`
Expected: PASS (on 2026-11-28 the same projects gave 37 passed, 3 skipped before this milestone's specs). Then the whole `pnpm test:e2e`, reported with its counts; a failure in another milestone's project is reported, not fixed here.

- [ ] **Step 5: Commit**

```bash
git add tests playwright.config.ts README.md docs
git commit -m "test(companies): company pages end to end, docs"
```

- [ ] **Step 6: Preview check (Nick's call, Needs Nick item 2)**

Only after Nick says the branch may be pushed: push it, deploy a preview, and run the done-when sequence in Chrome and Safari, desktop and phone. Until then, render the page in the built-in browser pane (Chromium) and in Playwright WebKit at 1280 and 390 px, and report the Safari app and the preview as not verified.

**Acceptance:**
- Spec 9 Done-when sentence for Milestone 24, in Chromium and WebKit.
- Spec 8 accessibility: axe on the company page and the merge dialog in light and dark.
