# Design system

Jobsmith's front end is copied from two design systems into this repo, so a
stranger can install Jobsmith with no private access.

## What was copied

| Source | What | From | Into |
|---|---|---|---|
| Minimal Design System (`@weeeha/ui`, MIT, same owner, private repo) | token file: primitive ramps, semantic layer, shadcn alias layer | commit `21610c6` on `main` | `app/globals.css` |
| shadcn `base-nova` (Base UI) | primitives | `shadcn add` | `components/ui/` |
| Super AI Components (public registry, same owner, no license file yet; the owner holds the rights) | application shell components | `shadcn add <registry url>` | `components/super-ai/`, plus their own `components/ui/`, `lib/` and `hooks/` dependencies |

## Order of preference for new UI

1. A Super AI Components registry item.
2. A `base-nova` primitive.
3. A component copied from the Minimal Design System (Radix-based; copy only when neither above fits).
4. New code.

## Token lint rules

`pnpm check:tokens` keeps `app/` and `components/` (outside `components/ui/`) on semantic utilities and stock shadcn variable names: no raw colors, no Tailwind palette classes, no arbitrary values other than a bare `var()` reference.

`components/ui/` and `components/super-ai/` are both excluded, because both are vendored registry code, never hand-edited for token compliance, rather than app code written against the token layer.

The `check-tokens-ignore-next-line` comment suppresses the check for the single line below it, and exists only for genuine false positives.
Every use must carry its reason in the same comment, for example `// check-tokens-ignore-next-line: "#face" is an anchor fragment, not a hex color`.

The lint reads text, not syntax: it has no real parser, so a regex literal or an apostrophe in JSX text can still cause a false positive.
That is what the suppression comment above is for.

## Re-sync

Token file: re-run the `git -C "$DESIGN_SYSTEM_DIR" show main:src/styles/globals.css > app/globals.css` command against a newer commit, re-run `pnpm check:tokens` and the axe suite, and update the commit hash above.

Registry components: re-run `shadcn add https://super-ai-components.vercel.app/r/<name>.json --overwrite` for that item, then re-apply anything listed under "Local changes" below.

Items installed so far (`<name>` above, one per file in `components/super-ai/`): `account-menu`, `app-sidebar`, `app-topbar`, `calendar-view`, `data-views`, `data-views-shared`, `feed-view`, `kanban-column`, `kanban-view`, `kbd`, `section-header`, `sidebar-nav`, `table-view`, `timeline-view`, `detail-view-shell`, `detail-tabs`, `detail-fields`, `use-container-width`, `empty-state`, `mode-tabs`, `field-row`, `reset-affordance` (installed as `field-row`'s own registry dependency; not wired up anywhere yet - see `FieldRow`'s `reset` prop doc comment).

`base-nova` primitives installed by name via `shadcn add` (earlier primitives predate this list): `dialog`, `select`, `textarea`, `sonner` (added the `sonner` package to `dependencies`), `toggle-group`, `toggle` (transitive dependency of `toggle-group`), `empty`, `combobox` (the Settings time zone field), `input-group` (transitive dependency of `combobox`).

Other dependencies: `@dnd-kit/core` `6.3.1` (not a registry item; the board's drag-and-drop primitive).

`pb-safe` utility: lives in `app/globals.css` next to the four `duration-*` utilities - `padding-bottom: max(0.5rem, env(safe-area-inset-bottom, 0px))`, for content that sits above the mobile bottom nav.

## Local changes

- `app/globals.css` (the copied token file): added the `pb-safe` utility class, `padding-bottom: max(0.5rem, env(safe-area-inset-bottom, 0px))`, for content that sits above the mobile bottom nav. Not part of the upstream token file; re-add it after a re-sync.
- `app/globals.css`, look and feel (2026-11-30, from the "Jobsmith look and feel draft" of 2026-11-26): four roles the draft proposed, added at Layer 2 with light and dark values and Layer 3 utilities.
  - `--surface-sunken` (`bg-surface-sunken`): board lanes and inset wells. Light base-100, dark base-950.
  - `--surface-scrim` changed from black 10% in both modes to ink-950 30% in light and black 65% in dark. The dialog and sheet backdrops now read it (`bg-surface-scrim`) instead of `bg-black/10` with a backdrop blur.
  - The rail set: `--surface-rail`, `--surface-rail-hover`, `--surface-rail-active`, `--text-on-rail`, `--text-on-rail-muted`. The rail is dark in both themes, so these are declared once in `:root` and never flip.
  - `--radius-group` (12px, utility `rounded-well`): lanes, menus and toasts, between the button (8) and card (16) radii.
  Upstream candidates for the Minimal Design System; re-add them after a re-sync.
- Vendored primitives, look and feel (2026-11-30): class strings only, no new props or behaviour. Re-apply after a re-sync.
  - `components/ui/button.tsx`: outline sits on `bg-card` with a `border-hover` hover (was the page colour, and `input/30` in dark); `sm` and `icon-sm` take the 8px radius and 14px text; a new `touch` size (44px) for phone rows; `transition-all` narrowed to colours and shadow.
  - `components/ui/badge.tsx`: 22px high, 6px radius (was a 20px pill); `transition-all` narrowed to colours.
  - `components/ui/input.tsx`, `textarea.tsx`: 36px input, `border-hover` border on `bg-surface-input`, `ring` border on hover. `components/native-select.tsx` and `components/chip-field.tsx` (app code) follow, so every field is the same height.
  - `components/ui/dialog.tsx`: 24px radius, 24px padding, 480px default width, overlay shadow, an 18px semibold title, and the backdrop on `bg-surface-scrim` with no blur. `components/ui/sheet.tsx`: the same backdrop.
  - `components/ui/dropdown-menu.tsx`: menus on `rounded-well` (12px) with the popover elevation, rows at least 32px high with an 8px radius.
  - `components/ui/sonner.tsx`: toasts on the 12px radius.
  - `components/ui/toggle.tsx`: `transition-all` narrowed to colours.
  - `components/super-ai/detail-tabs.tsx`: 40px tabs, 20px apart, no side padding, the count as plain secondary text.
  - `components/super-ai/mode-tabs.tsx`: a segmented switch, a muted track with the pressed item raised on the card surface (its hairline is an inset ring, so the focus ring still shows on the pressed item).
- Look and feel, stage 2 (2026-11-30): the remaining screens and popups.
  - `app/globals.css`: a `well` utility for a grouped box inside the app. From md up the page sits in the bordered panel, so it is a sunken 8px well with no border (a card there would be a card in a card); on a phone, where there is no panel and the sunken colour equals the page in dark mode, it stays the raised 16px card with a 10% hairline. Home, Prep, the fit card, Funnel tiles, Quick-fire, Drill, the Prep bridge, the research and compare panels and the job's Next action use it in place of the hand-copied `rounded-xl bg-card ring-1 ring-foreground/10` shell. Lists that sat in a bordered box (Library, Prep questions, Funnel on a phone, Settings tokens, People, Timeline) keep their hairlines without the box, and notices drop their border (`rounded-lg bg-muted p-3`).
  - `app/globals.css`: `--brand-mark` (#e8632b, utility `fill-brand-mark`), the orange bar of the Jobsmith mark and nothing else. The signed-out pages draw the mark inline (`components/auth/auth-mark.tsx`) because `/brand/*` sits behind the session gate.
  - `components/super-ai/field-row.tsx`: the label sits above its field at 14px medium (was a 6rem label column), as the draft's forms have it.
  - `components/ui/dialog.tsx`: the footer is a plain row of right-aligned buttons, no tinted band.
  - `components/ui/button.tsx`: `border-transparent` moved from the base into the variants that want it. A `Link` built from `buttonVariants` gets no class merge, so the outline variant's border colour lost to the base's transparent one and outline links showed no border.
  - `components/super-ai/account-menu.tsx`: the menu opens to the right of the rail, aligned to its foot (`side="right" align="end" sideOffset={12}`).
  - `components/super-ai/mode-tabs.tsx`: `spacing={0.5}`. At the default 0 the toggle group squares its items off (`rounded-none` wins on specificity).
  - App code: `components/segmented.ts` holds the segmented switch classes for a ToggleGroup in app code (Preferences' work modes and seniority); the Reports window links use the same look as links. The signed-out pages (`components/auth/auth-shell.tsx`, login, setup) are one bordered panel, 400px, 32px padding, with the mark and a 20px title, instead of the `Card` primitive. Every app page heading is 20px over a 28px line, and pages are padded 20px on top and 24px at the sides (16px on a phone).
- Look and feel, stage 3 (2026-11-30, draft v10, "style first"):
  - `app/globals.css`: three surface levels. `--surface-page` is the grey backdrop behind the rail and the panel (light ink-200, was base-50); a new `--surface-panel` is the soft grey page panel (light ink-100, dark #161616), and the whole screen on a phone; everything raised stays `--surface`/`--card`/`--popover`, white in light and one step up in dark (#212121, was base-900, with `--surface-secondary` #2a2a2a and `--surface-tertiary` #333333 a step above that). `--surface-sunken` (lanes) is #ececee and #111111. New: `--surface-fill` (a 6% and 8% tint for chips, switch tracks, notes and wells, so they read on any level), `--border-control` (input borders, 3:1 or more on white, the panel and a lane), `--elevation-lift` and `--elevation-lift-hover` (a borderless card's lift; dark lifts by a surface step instead). `--text-tertiary` moves to #60606a, which holds 4.5:1 on the new greys. The `well` utility is now the fill tint everywhere, and the `chevron`, `chevron-first`, `chevron-last` and `chevron-none` utilities draw the stage strip.
  - `components/ui/card.tsx`: borderless, `shadow-lift` in light and no shadow in dark, a 2px ring when keyboard focus is inside. `components/ui/badge.tsx`: the secondary chip is the fill tint with secondary text. `components/super-ai/detail-tabs.tsx`: one underline that slides (transform) to the selected tab, measured with a ResizeObserver, the selected tab's own border as the fallback until then; counts at regular weight, tertiary unless selected. `components/super-ai/mode-tabs.tsx`: the raised-pill segment (white on a lift shadow, one surface step in dark, on a tinted track).
  - App code: `components/board/job-card.tsx` is borderless and lifted, with a focus ring and a primary ring while its Move menu is open. `components/job/stage-stepper.tsx` is one strip of joined chevrons with the names inside, a status line under it and, on a phone, the current stage plus an All stages list. `components/card-actions.ts` holds the hover-and-focus reveal for a card's actions (Companies; a More menu replaces the row on touch); `components/feed/track-company-dialog.tsx` gained optional `open` and `onOpenChange` so a menu item can open it.
- Micro-interactions (2026-11-30, asked for with the look and feel). They read the existing motion tokens (`duration-fast` 100ms, `duration-base` 200ms, `ease-enter`, `ease-standard`), animate only colour, shadow, opacity and `scale`/translate, never `transition-all`, and the reduced-motion block at the foot of `app/globals.css` takes every duration to 1ms and stops every `animate-*`.
  - `components/ui/button.tsx`, every variant: a press moves the button down 1px (it never changes size) and takes a deeper fill (`active:bg-surface-tertiary` on outline, ghost and secondary, the full primary on the filled button), 100ms ease-out. Not on menu triggers (`aria-haspopup`), and no move under reduced motion. Every other pressable control (toggles, tabs, menu items, rail and nav links, filter chips) presses the same way. Cards do not move on hover; they take the deeper `shadow-lift-hover` only (2026-12-09, replacing the 97%/92% press scale and the 1px hover lift).
  - `components/super-ai/mode-tabs.tsx` and `detail-tabs.tsx`: the pressed item's fill and shadow, and the tab underline, fade between items over 200ms.
  - `components/board/job-card.tsx`: on hover a card deepens its border and takes the popover shadow over 200ms; it never moves, so nothing beside it shifts.
  - `components/ui/dialog.tsx`: a dialog fades in with 8px of upward travel over 200ms (was a 95% zoom at 100ms), and its backdrop fades over the same 200ms.
  - Unchanged and already quiet: menus and popovers (fade, a 95% zoom and 8px of travel at 100ms), the sheet's slide, sonner's toast entrance, dnd-kit's drop animation for a dragged card.
- `components/shell/rail-icons.tsx` (app code): the rail's current page shows a filled form of its icon, so it differs from the rest by shape as well as fill. lucide ships no filled icons, so the filled forms are drawn from lucide's own path data (ISC): the outer shape filled, inner details cut out in `--surface-rail-active`. Line-only glyphs take their nearest solid reading (bars for Board, books for Library, knobs for Preferences, a tile for Feed). The phone bar keeps the outlines.
- `hooks/use-mobile.ts` (Super AI Components, a dependency of `sidebar`): added one `eslint-disable-next-line react-hooks/set-state-in-effect` on the initial `setIsMobile` call, because the initial value needs `window.innerWidth`, which is only known once this effect runs client-side. No other change; safe to re-apply after a re-sync.
- `components/super-ai/account-menu.tsx` (Super AI Components): made `background`/`onBackgroundChange` optional and render the Background heading, its radio group and the separator before it only when both are supplied, because Jobsmith Core has no persisted background preference to back that control and an unwired swatch group is a control with no effect. Should go upstream to the registry so consumers without a background preference don't ship a dead control.
- `components/super-ai/account-menu.tsx`'s own doc comment (`Spec: docs/design-system/component-specs.md#b8-account-menu`) points to a spec file that lives in the Super AI Components registry's own source repository, not under this repo's `docs/`. Nothing is missing here; that path is simply not resolvable from Jobsmith.
- `components/super-ai/account-menu.tsx` (Super AI Components): added an optional `balance` prop (`{ text, tone }`) that renders one line under the identity block (`data-slot="account-menu-balance"`, `text-destructive` in the warning tone), because the hosted build shows the credit balance there. With no prop the menu renders exactly as before. Re-apply after a re-sync; it could go upstream.
- `components/job/job-tabs.tsx` passes `className="flex-wrap"` to the vendored `DetailTabs`
  (`components/super-ai/detail-tabs.tsx`) so five and then six tabs wrap to a second row at phone
  width instead of forcing the page wider. `DetailTabs` already accepts a `className` prop
  (`DetailTabsProps.className`), so this needed no change to the vendored file itself - nothing to
  re-apply after a re-sync.

## Overlay primitives (2026-12-01)

Shared pieces for the Feed redesign and the company profile, from the look-and-feel draft. No screen uses them yet; `/dev/primitives` shows them in development (signed in, never in production).

- `components/float-panel.tsx`: the floating side panel. `FloatPanel` is Base UI's Dialog: modal (focus trapped, the page behind hidden from assistive tech and not scrolling), Escape and a scrim click close it, and focus returns to what opened it. It sets `aria-modal="true"` itself, because Base UI does not. Geometry lives in the `float-panel` utility in `app/globals.css`: 12px off the top, right and bottom edges, `min(880px, 100% - 24px)` wide, 16px radius, the overlay shadow; under 640px it covers the screen with no radius or edge (owner decision: on a phone, overlays go full screen). `FloatPanelHeader` is the top row: back (closes, or runs `onBack` to return to a previous panel), a short label, actions and an optional close. `FloatPanelBody` is the scrolling region (`role="region"`, named), with `FloatPanelNav` beside it: a 200px section list on the right with counts and an attention dot (`bg-status-action`), a 44px-high strip above the content on a phone.
- `components/person-avatar.tsx`: a photo in a circle at 24, 32 or 48px, or initials on the fill tint when there is no photo or it fails to load. Initials, never a silhouette, so a person without a photo reads like a company without a logo. Text stays at 12px or larger, so the 24px circle shows one initial. Decorative unless given `label`.
- The company logo tile is built on `feat/companies-redesign` (it owns the logo data); there is one logo component, not two.
- `app/globals.css`: the `well` utility is now white (the raised surface in dark) with a 1px `--border` hairline and the 8px radius, in place of the fill tint (owner decision of 2026-12-01: wells are a surface with an edge, not a fourth grey). Every screen that uses `well` (Home, the Job page's Next action, Prep, Compare, Funnel tiles, the fit card and others) takes it.

## Companies and the company profile (2026-12-01)

Screenshots: `docs/screenshots/companies-redesign/` (1280 and 390, light and dark, Chromium and WebKit, fictional data).

- `components/companies/company-logo.tsx`: the one company logo tile. The uploaded image on a white tile with a hairline, or the monogram on the fill tint when there is no logo or the image fails to load (it tries again when the logo is replaced). Four sizes on the radius steps: 20, 24, 40 and 56px. The 20px tile shows one letter, because two do not fit at 12px text. Decorative unless given `label`.
- `components/companies/company-card.tsx`: one company on the Companies page. The name is a link that opens the profile (`/companies?company=<id>`), with no underline. Actions show on hover and keyboard focus; a touch screen keeps them visible or behind More.
- `components/companies/company-profile-panel.tsx`: the profile, on `FloatPanel` with the section list at the side (a strip on a phone). Sections: Overview, Jobs, People, Reviews, Research. It shows only what the app stores: Reviews is an empty state (nothing is fetched and no summary is stored yet), and the draft's product images and headcount facts are left out. The view model is `lib/companies/profile.ts`; a person on several jobs shows one role, in the order of `COMPANY_ROLE_ORDER`.
- `FloatPanelHeader` takes a `className`, so a panel can put its own block under the top row without a second hairline.
- `app/globals.css`: the `dialog-fields-tall` utility is the scrolling field area of a tall dialog (Edit company), `min(36rem, 70dvh)`.
- Logos are stored as assets of kind `logo` through the storage provider (`lib/companies/logo.ts`): PNG, JPG or WebP by their first bytes, SVG refused, 1 MB at most. No third-party logo service is called.

## Row actions and links (2026-12-04)

Three rules for every list row, card and table row, on every screen:

1. **Row actions show on hover or keyboard focus, never on every row at rest.** Wrap a row's buttons in `<RowActions>` (`components/row-actions.tsx`) and give the row `ROW_CLASS` (`components/card-actions.ts`; the Card primitive already has `group/card`). At rest the actions are invisible and take no pointer but keep their space, so nothing moves on hover (design rule 10); Tab reaches them and shows them; an open menu of theirs keeps them shown. On a touch screen a row with several actions shows a More menu (pass the same actions as `menu` items); a row with one action keeps it visible. In a table the actions go in the last cell, under a header that says "Actions" to a screen reader only, and the cell keeps its width while they are hidden (`components/jobs/table-row-actions.tsx`).
2. **A company name links to its profile and a role title links to its job, everywhere.** Use `CompanyLink` (`components/companies/company-link.tsx`, `/companies?company=<id>`) and a `Link` to `/jobs/<slug>`. When the whole card is the click target, the title is a stretched link (`after:absolute after:inset-0`) and every other link or button in the card sits above it (`relative z-10`), as siblings: links are never nested.
3. **Every card and list row is one click target that opens its item** (Nick, 2026-12-04: "all card should be clickable"). The row's one real link is its title, with `STRETCHED_LINK_CLASS` (`components/card-actions.ts`): its `::after` fills the row, so a click anywhere opens the item and the pointer is a hand over the whole row. The company link and the actions stay above it (rule 2). The row shows a hover state (a card lifts; a plain list row takes `ROW_HOVER_CLASS`, a fill that bleeds 8px past the text). Keyboard focus stays on the one link, named "<role> at <company>" for a job, so the row is never an extra tab stop. A table row cannot hold a stretched link (its pinned Role cell is a positioned box, which stops the `::after`), so it is a `ClickableRow` (`components/clickable-row.tsx`): a click on any plain cell follows the row's job, and a click on a link, a button, a menu or a dialog it opened, or one that ends a text selection, does not.

Checked by `expectRowActionsAtRest` (`tests/e2e/row-actions.ts`), which `tests/e2e/axe-routes.spec.ts` runs on every signed-in route on a desktop pointer: any visible actions group at rest fails it, and so does a first row whose actions do not appear on hover. Specs reach a row action with `clickRowAction` from the same file. Rule 3 is checked by `expectEmptyAreaOpens` (same file): it clicks a point of a row that holds no control and no link text and expects the item to open. `tests/e2e/card-click.spec.ts` runs it on the Board, the Table and the Library, `home.spec.ts` on a Home row and `feed-page.spec.ts` on a Feed card; with the overlay hidden it fails.

Left alone on purpose, since none is a row of a list: the expanded message's actions (Communications), the Feed item panel, a failed generation's Retry notice, Super AI feed rows (each row is itself a button), the Speak player, billing plan cards, pack notices, the Timeline tab's form, and the remove buttons inside editor dialogs and skill chips (form controls, not row actions).

Rows that open their item from anywhere: Home (due items, new roles, recent pushes), Board (cards, phone list, closed list), the Table (active and closed), the Feed, the Library list, the Reports job lists, the job page's document list, the company card (already so, edited by another session), and the rows of the company profile panel and the notification list (each row is already one link). Left as they are: the Prep question list (a row holds a question with its own Listen and mark controls, not one item to open), the version list (each version line offers both open and compare), the calendar (each event is already a link), the Reports detail tables (a table of links to filtered views), and the admin users list (an internal page).

## New application code (no registry or primitive match)

- `components/shell/app-rail.tsx` and `rail-classes.ts` (look and feel, 2026-11-30): the desktop navigation rail from the look-and-feel draft. It replaces the vendored `AppSidebar`, `SidebarNav` and `SidebarProvider` in `components/app-shell.tsx`; the registry's sidebar is a labelled 256px column with a collapsed icon mode, and the draft's rail is a fixed 64px dark column with tooltips, which that sidebar's collapsed mode does not draw (its rail stays on the light sidebar surface and hides the account menu). Built from `Tooltip`, `next/link`, lucide icons and the rail tokens. The page sits in one `rounded-xl border bg-card` panel beside it. The bell (`components/notify/bell.tsx`, `placement="rail"`) moved from the top bar into the rail; the top bar (`AppTopbar`) stays on phones only, because a phone has no rail and the bell needs a home. The bell polls, so the shell mounts it once, in whichever place shows, after hydration (`useWideScreen`).

- `components/credits/credits.tsx`, `quota.tsx`, `paywall.tsx`: hand-written stand-ins for the Super AI registry items `credits`, `quota` and `paywall`. The registry could not be fetched when the credits milestone was built (no network), so they are plain markup on semantic tokens (a `role="progressbar"` bar on `bg-muted`, `bg-primary` filling to `bg-destructive` when full) and are subject to `pnpm check:tokens`. When the registry can be reached, install the three items into `components/super-ai/`, adapt the wrappers in `components/settings/plan-section.tsx` and `components/generate/write-dialog.tsx`, never the vendored files, and remove these.
- `components/ui/popover.tsx`: written by hand to the `base-nova` popover shape (Base UI `Popover` with the registry's classes), because the shadcn CLI could not be run without a network. Used by the bell (`components/notify/bell.tsx`); replace it with the CLI's file when a network is available.
- `components/notify/bell.tsx`, `notification-list.tsx`: the notification bell in the `AppTopbar` actions slot. The registry has no notification-centre item; the bell is an icon `Button` in a `Popover` holding a list of links.
- `components/feed/feed-list.tsx`, `item-row.tsx`, `group-menu.tsx`, `feed-filters.tsx`: the Feed page. The registry's `feed-view` wraps each whole row in one `<button>`, so a row cannot also hold "Add to board" and "Dismiss" without nesting interactive elements (axe `nested-interactive`). The list therefore reuses its sticky group header markup and tone-free group naming, and each row is an `<li>` with a link that opens the sheet and sibling action buttons. Controls are the registry's `ModeTabs`, `EmptyState`, the `base-nova` dropdown menu and a plain GET form on native controls.
- `components/research/refresh-dialog.tsx`, `refresh-notice.tsx`, `write-new-version.tsx`, `whats-new-panel.tsx`: the research refresh. The dialog is the vendored `Dialog` with a `Textarea` and `Button`s; the notice is one `text-muted-foreground` line with a small outline `Button`, as the pending row of `components/generate/*` is. The panel is a native `<details>` in a `rounded-lg border border-border` box with a plain list, because the registry has no disclosure that stays open by default and keeps the keyboard behaviour for free. "Write a new version" reuses `CostLine` and `RefusalNotice` from `components/credits/`. All of it is subject to `pnpm check:tokens`.
- `components/settings/plan-section.tsx`, `usage-section.tsx`: the Settings sections "Plan and credits" and "Usage", on the shared `SettingsSection`.

- `components/markdown.tsx` and `components/copy-button.tsx`: hand-written, not vendored. The
  Super AI Components registry has chat/agent-output-shaped markdown renderers (`ai-doc-block`,
  `answer-block`) but nothing that is a plain sanitized GFM viewer, and no reveal-once-secret or
  copy-a-value pattern at all. Both are ordinary app code, fully subject to
  `pnpm check:tokens` (unlike `components/ui/` and `components/super-ai/`, which are excluded as
  vendored) and hand-maintained the same as any other file under `components/`.
- `components/job/review-notice.tsx`: hand-written, not vendored. The registry has no "needs review"
  or similar inline notice pattern to copy from; it reuses the exact
  `rounded-lg border border-border bg-muted p-3 text-sm` shell `job-header.tsx`'s own closed-job
  banner already uses, rather than inventing a second one.
- `components/onboarding/upload-zone.tsx`: hand-written, not vendored. Neither the registry nor
  `base-nova` has a file drop target. It is a dashed `border-input` box around a registry `Button`
  ("Choose a file"), so the keyboard path never depends on dragging; the drop handler is extra. The
  file input inside it is hidden from assistive tech because the button is its label and trigger.
- `components/generate/*` (Write dialog, pending row, failed row, warnings list): hand-written, not
  vendored. The registry has no "job is running" row. The pending row is one `text-muted-foreground`
  status line with a counting figure, the failed row is `text-destructive` text beside a registry
  `Button`, and the warnings list reuses the `rounded-lg border border-border bg-muted p-3` notice
  shell of `components/job/review-notice.tsx`. The dialog is the vendored `Dialog` with a `Textarea`.
- `components/chip-field.tsx`: hand-written, not vendored. Neither the registry nor `base-nova` has
  a free-text multi-value field (the `combobox` multiple mode picks from a fixed list), and the
  Preferences lists (titles, locations, keywords) take any text. Chips are plain `bg-muted` spans
  inside an `input`-shaped box with the same border, ring and invalid treatment as `Input`; each
  chip submits as its own hidden input, so the server reads the list with `FormData.getAll`.
- `components/compare/carry-panel.tsx` and `components/compare/conflict-card.tsx`: hand-written. The
  registry has no merge or choose-between-two-texts pattern. The card is a `fieldset` with a legend
  and the installed `radio-group` (Keep my edit, Take the new text, Write it myself) over three
  read-only text blocks; the panel adds a `whitespace-pre-wrap` preview and the Save button, in the
  same `rounded-lg border border-border` shell as the other notices. `components/compare/carry-banner.tsx`
  reuses the review notice's `rounded-lg border border-border bg-muted p-3 text-sm` shell.
- `components/settings/settings-section.tsx`: hand-written. The two-column Settings layout
  (intro left, content right, a hairline between sections) from the M5 Settings drafts. The
  registry's `section-header` is a single heading row, not a two-column form section.
- `components/home/home-skeleton.tsx`: hand-written, built from the vendored `components/ui/skeleton.tsx`
  primitive. It repeats the attention row's card and row rhythm so Home loads without a jump;
  the pulse stops under `prefers-reduced-motion` through the existing rule at the foot of
  `app/globals.css`.
- `components/fit/fit-chips.tsx`: hand-written, a thin wrapper over the vendored `Badge`. The
  drafts' Approved, Pending and Action badge variants are `Badge variant="secondary"` with the
  `status-*-soft` background and the matching `status-*` text token; neutral and outline are the
  plain `secondary` and `outline` variants. The score band to tone mapping lives here and the band
  thresholds in `lib/fit/bands.ts`, so chip colors are decided in one place.
- `components/fit/fit-result.tsx` and `components/fit/fit-card.tsx`: hand-written. The fit card from
  the M5 Part B drafts in all its states. Its surface reuses the Home side cards' shell
  (`rounded-xl bg-card ring-1 ring-foreground/10`); the failed-filter box is a `bg-muted` tint
  inside it, not a second card. The scoring placeholder bars are the vendored `Skeleton`, and the
  global reduced-motion rule stops their pulse.
- `components/preferences/preferences-section.tsx`: the two-column Preferences section, moved out
  of `preferences-form.tsx` unchanged (plus a heading-named region) so the "Test against a
  posting" box below the form sits in the same columns.
- `components/preferences/test-posting-box.tsx`: hand-written. The test box's filter rows are a
  plain list with a hairline between rows; the registry's `table-view` is a sortable data table,
  more than four fixed rows need.
- `components/prep/` (Prep hub): hand-written, built from `Badge` (through `ToneChip` in
  `components/fit/fit-chips.tsx`), `Button`, `EmptyState` and the Home side cards' shell
  (`rounded-xl bg-card ring-1 ring-foreground/10`). `mark-chip.tsx` is the Shaky, Okay and Solid word
  with its `status-*-soft` tone (a word first, tone second). `mark-buttons.tsx` is the three
  `aria-pressed` buttons, shared with the Quick-fire screen and the later players. `bank-card.tsx`
  is one card per question bank or call card; `question-list.tsx` is the section-grouped question
  list with a native `details` disclosure per row, so the list stays scannable at phone width and
  the control is keyboard reachable with no script. `rebuild-button.tsx` and `bank-warnings.tsx`
  are the safety-net button and the collapsible "Check the bank" list. The registry has no
  question-list or confidence-mark pattern. After a write the client calls `router.refresh()`;
  the prep actions never `revalidatePath`, because the job page reads the database on every
  request (it calls `requireUser()`, which reads cookies) and has no server cache to invalidate.
- `components/player/` (Quick-fire screen): hand-written, built from `Button`, `buttonVariants`,
  `EmptyState` and the same card shell as the hub (`rounded-xl bg-card ring-1 ring-foreground/10`).
  `quick-fire-card.tsx` is the question, the digit countdown, the revealed Spine, the shared
  `MarkButtons` and the round summary; `quick-fire-round.tsx` starts the session and orders the round;
  `use-countdown.ts` is the one-second timer. The registry has no flash-card or timed-recall pattern,
  and the countdown is plain digits (hidden from assistive tech, with one polite announcement per
  question) so nothing animates.
- `components/player/` (Quick-fire, and the shared home of the later Listen and Drill players):
  hand-written, built from `Button`, `EmptyState`, `MarkButtons` and `MarkChip`. `quick-fire-round.tsx`
  is the client shell that starts the session on mount and seeds the order from its id;
  `quick-fire-card.tsx` is the question, countdown, Spine reveal and round summary on the Home side
  cards' shell. `use-countdown.ts` is a one-second countdown hook. The registry has no
  timed-recall card. The card has no motion of its own (digits only), so `prefers-reduced-motion`
  needs nothing beyond the global rule; it is keyboard complete (space or Enter for next, keys 1 to
  3 mark) with a visible Next button for everyone else.
- `components/prep/audio-panel.tsx` (Prep hub audio line): hand-written, built from `Button`, `Dialog`
  and the hub card's text sizes. It is the bank card's audio line ("Audio ready", "Audio: 61 of 96
  clips", "Browser voice") with a Prepare audio button that calls the batch action on the fit card's
  rhythm (`FIT_POLL_MS`, `FIT_POLL_MAX`, one minute after a rate limit) and a Delete audio button
  behind a confirm dialog. Progress is text, not a bar, so nothing animates; "Audio ready." is announced
  once through the live announcer. The registry has no batch-progress pattern.
- `components/player/` (Listen screen): hand-written, built from `Button`, `buttonVariants`, `MarkButtons`
  and the hub's card shell. `listen-player.tsx` is the client shell (sticky header with "Question 7 of
  32" and the section, controls, transcript, sticky mark bar); `player-controls.tsx` is play and pause,
  previous, next, repeat and the speed select; `transcript.tsx` shows the current question's blocks, with
  the playing block marked `aria-current`, note blocks dimmed, "Browser voice" and "Check this clip" notes.
  `engine.ts`, `speaker.ts` and `media-session.ts` hold no markup: they are the playback hooks over
  `lib/prep/engine-state.ts`. The registry has no audio-player or transcript pattern. Playback never
  starts without a press of Play, nothing animates (so `prefers-reduced-motion` needs nothing beyond the
  global rule), and every control is a native button with an accessible name and the shared focus ring.
- `components/prep/offline-panel.tsx` and `components/prep/install-hint.tsx` (Prep hub, Save for offline): hand-written,
  built from `Button`, `LocalTime`, the live announcer and the hub's card shell (`rounded-xl bg-card ring-1
  ring-foreground/10`). The panel is one card per job above the bank cards: the size it will take ("38 MB, 96
  clips"), a text progress line ("Saving 40 of 96", no bar, so nothing animates), then "Saved" with the date
  and Remove saved copy, or the failed count with Try again. It never saves without the press, and
  "Saved for offline." is announced once. The hint is a native `details` card (keyboard reachable with no
  script) with a Dismiss button remembered in `localStorage`; it is not rendered inside an installed app or
  where Cache Storage is missing. Both render nothing on the server and decide after hydration through
  `useSyncExternalStore`. The registry has no install-prompt or offline-storage pattern.
- `components/offline/offline-notice.tsx` and `app/offline/page.tsx` (the offline page): hand-written, built from
  `buttonVariants` and the hub's card shell. A public page (no session check; the worker stores it on install) with
  "You are offline." and, read from Cache Storage, "Open a saved job": one card per saved job with a Listen, Drill
  and Quick-fire link per bank and a Listen link per pitch. The links are plain anchors, not `Link`, so each is a
  document load the worker answers from the saved job's cache. The registry has no offline-fallback pattern.
- Milestone 10 end to end (`tests/e2e/prep-phone.spec.ts`): no new UI. The hub with the offline panel (not saved and
  saved) and the offline page (online and with `setOffline`) are scanned with axe in light and dark through the
  existing `scanForViolations`. Offline checks use `context.setOffline`.
- `components/native-select.tsx`: hand-written. A styled native `select` with the field look of `Input`.
  Base UI's `Select` is the primary choice, but the speed list and the device-voice list (often over a
  hundred entries) are better in the phone's own picker, and a native element keeps keyboard and
  screen-reader behaviour with no script.
- `components/settings/voice-section.tsx` (Settings, Voice): hand-written, built from `SettingsSection`,
  `Input`, `Label`, `Button`, `Dialog` and `NativeSelect`. The provider's voice list loads on demand
  through `loadVoicesAction` (a clear failed state with a retry, and text fields when the list is empty),
  the device voices come from `speechSynthesis.getVoices()` and refill on `voiceschanged`, and "Delete
  all audio" sits behind a confirm dialog with the same shape as the job page's. The registry has no
  settings form with a device-dependent list.
- `components/player/` (Drill screen): hand-written, built from `Button`, `buttonVariants`, `EmptyState`,
  `MarkChip` and the hub's card shell. `drill-player.tsx` is the client shell (a Start card, the hidden
  question, the gap, the reveal with the Spine first, the three large mark buttons and Skip);
  `drill-timer.tsx` is the countdown as a `role="timer"` with one polite status that speaks only at 30 and
  10 seconds left; `drill-summary.tsx` is the marks given, what is still shaky and "Drill the shaky ones
  again". The pure loop lives in `lib/prep/drill-state.ts`, the order in `lib/prep/order.ts`. The mark
  buttons are not `MarkButtons`: that component shows a pressed state for a standing mark and sits in a
  row, while the drill wants three equal 56 px targets and no pressed state, so they share `useMark`
  (one write path, one announcement) and differ only in markup. Nothing makes a sound before Start is
  pressed, nothing animates (so `prefers-reduced-motion` needs nothing beyond the global rule), and keys
  1 to 3, Space and the right arrow work with no pointer. The registry has no timed-recall or
  self-grading pattern.
- Milestone 8 end to end (`tests/e2e/prep-drill.spec.ts`): no new UI. Drill's state is not in the URL, so its
  axe scans run on the live page in each color scheme through the existing `scanInPlace` instead of reloading as
  `scanForViolations` does; the hub and the start screen still use the shared helper. `stub-media.ts` is a test-only stand-in for
  the microphone and `MediaRecorder`.
- Milestone 7 end to end (`tests/e2e/prep-voice.spec.ts`): no new UI. The Listen screen, the hub's audio
  panel and the Settings Voice section are scanned with axe in light and dark through the existing
  `scanForViolations`, so the voice specs add no component or token of their own. `stub-speech.ts` and
  `fake-speech-server.ts` are test-only helpers under `tests/e2e/`.
- `components/library/` (Library list and item page): hand-written, built from `ToneChip` and `Badge`,
  `EmptyState`, `Input`, `Button`, `NativeSelect`, `ChipField`, `ModeTabs`, `FieldRow`, `Textarea`,
  `Markdown`, `MarkChip` and the hub's list shell (`rounded-lg border border-border` with hairlines).
  `library-filters.tsx` is a plain GET form (`q`, `kind`, `tag`, `archived=1`) so search and filters are
  URLs and need no script; `library-list.tsx` is one row per item (kind chip, title link, first line,
  tags, "Used in N jobs"); `item-editor.tsx` is the Edit toggle of the Documents tab (Write and Preview,
  title, tags in `ChipField`) plus the Archive and Restore button; `item-view.tsx` and `mark-history.tsx`
  are the item page and its per-job marks. The registry has no search-and-filter list or tag editor.
  Edits and archiving call `router.refresh()`; the library actions never `revalidatePath`, because both
  pages read the database on every request.
- `components/library/save-to-library-button.tsx` and `new-item-dialog.tsx`: hand-written. The button is
  a ghost `Button` with an icon, used in the hub's question disclosure, Listen's footer and the Drill
  summary; its result is a sonner toast ("Saved to library." or "Already in your library.") with an Open
  link, and the same sentence goes to the live announcer. The dialog is the board's Add job dialog shape
  (`Dialog`, `FieldRow`, `Input`, `Textarea`, `NativeSelect` for the kind, `ChipField` for tags) with a
  fresh form state per open and focus sent to the first field in error. The registry has no
  save-to-collection pattern.
- Library Quick-fire (`app/(app)/library/quick-fire`): no new component. `QuickFireCard` and `QuickFireRound`
  take `scope="library"`, a null job, a back label and an empty title, so the same card runs the round over
  every active job and the library. Library questions carry no number, so the summary shows none. The Library
  page header gains two outline links, Quick-fire and Drill, built from `buttonVariants`.
- Library Drill (`app/(app)/library/drill`): no new component. `DrillPlayer` and `DrillSummary` take
  `scope="library"` with no job: marks use the library scope, the Record my answer controls and the Save to
  library button are left out, and the back and "Drill the shaky ones again" links point at the Library. An
  optional `ensureAudio` callback asks for the clips of the next two questions in the background; until one
  exists a step speaks through the browser voice, and a clip arriving mid-question never restarts the speech.
- Milestone 9 end to end (`tests/e2e/prep-library.spec.ts`): no new UI. The Library list, an item page, Library
  Quick-fire and Library drill are scanned with axe in light and dark (`scanForViolations` for the two server
  pages, `scanInPlace` for the two that keep their state in the page), and checked for sideways scroll at 390 px.
  The context document's two new sections are text, so they need no component or token.
- `components/funnel/` and `components/reports/` (the Reports pages): hand-written, built from `Card`, `Badge`,
  `Button`, `buttonVariants`, `Dialog`, `Input`, `FieldRow` and `EmptyState`. `funnel/bar-list.tsx` is the bar
  list: a bar is a plain element in one hue (`bg-chart-1`) on a `bg-chart-grid` track, sized by `w-[var(--share)]`
  with the variable set from a `style` prop so `pnpm check:tokens` sees no arbitrary value, the number printed
  beside every bar in foreground text (so contrast never rests on the bar hue), no legend. `funnel/window-toggle.tsx`
  is three links to `?window=` with `aria-current`, and carries a page's other address values; `funnel/search-start.tsx`
  is the search start line with an Edit dialog; `funnel/tiles.tsx` is the four headline numbers. `reports/report-card.tsx`
  is a dashboard card: an `article` named by its title, whose title link is stretched over the card so the whole
  card is one click target. `reports/charts.tsx` holds the column chart, the split bar and the count rows the cards
  draw. `reports/report-table.tsx` is the flat table used inside a white box (first cell of each row is the row
  header, number columns right-aligned with tabular figures, `phone: false` drops a column below `md`).
  `reports/pick-bars.tsx` is a bar list whose rows are links that pick a stage; `reports/link-switch.tsx` is a
  segmented switch whose options are links. Every control on a report page is a link, so the address holds the
  whole view and the pages render on the server with no client table. The registry has no bar list, link switch
  or stat tile.
- Reports end to end (`tests/e2e/reports.spec.ts`; Milestone 29's `funnel.spec.ts`, renamed with the page): the
  dashboard and the six report pages are scanned with axe in light and dark through `tests/e2e/routes.ts` and
  checked for sideways scroll at 390 px. `tests/e2e/links.spec.ts` opens every address the app links to and fails
  on a missing or broken page. The old chart-and-table twin (`chart-with-table.tsx`) and the `TableView` sections
  (`tables.tsx`) left with the Funnel page.
- Decision: no chart library. The page draws a handful of horizontal bars, which are plain elements; a library
  would add a client bundle, its own color handling outside the token layer and an SVG that needs a text twin
  anyway. Every chart already has a table twin, so the table is the accessible form and the bars are the
  glance.
- Milestone 33 role packs: the first-run "Roles you're looking for" field uses the installed `select`
  (`app/(auth)/setup/setup-form.tsx`). The Settings Role pack list (`components/settings/pack-section.tsx`) is the
  installed `radio-group` with a label and a description per row, and the switch confirmation
  (`components/settings/pack-switch-dialog.tsx`) is the installed `dialog` with the same Cancel and action footer as the
  other confirm dialogs. No new primitive was added. The dialog's template is a plain ordered list of stage labels.
- `components/compare/` (split view, inline view, `change-navigator.tsx`, `version-picker.tsx`):
  hand-written. The registry has no diff or compare view, so the compare rows (a two column grid on
  wide screens, one column inline on a phone, with `del` and `ins` marks on the `status-*-soft`
  tokens) are plain app code. The change navigator is a button pair plus the `]` and `[` keys over
  the visible rows, announced through the live announcer, because the registry has no
  next-change control. The version picker is two native selects on wide screens and the vendored
  `Sheet` behind a "Versions 1 and 2" button on a phone.

- `components/debrief/quick-form.tsx`, `choice-chips.tsx`, `notes-field.tsx` (Debrief, 2026-12-07): the quick form from the Debrief draft. Ratings, outcomes and next steps are `ChoiceChips`, a row of native radios drawn as chips (arrow keys move, one tab stop), because the registry's toggle group is buttons with `aria-pressed` and the draft needs one value per question. Bank questions are a `NativeSelect` with an option group per bank and section. `NotesField` is a `Textarea` plus a native file input that reads text files up to 1 MiB in the browser.
- `components/debrief/review-screen.tsx`, `suggestion-row.tsx`, `edit-suggestion-dialog.tsx` (Debrief, 2026-12-07): the review page. A row is a focusable `li` whose `a`, `r` and `e` keys act only when the row itself has focus (never globally, never with a modifier), with Accept and Reject as `aria-pressed` toggles and Edit as a ghost button, so every action also has a tab stop. The apply bar is sticky above the phone nav (`bottom-16 md:bottom-0`) with a polite live tally. The edit dialog is the vendored `Dialog` with fields per kind. Marks reuse `MarkChip`; warnings use `text-status-action`, applied rows `status-approved`.
- `components/debrief/debriefs-block.tsx` (Debrief, 2026-12-07): the Prep tab's Debriefs list, one bordered row per interview held with its date, state and one link (Debrief, Review as primary, or Open), each labelled with the stage for a screen reader.

## Hosted account pages

- `components/auth/auth-shell.tsx`: hand-written, not the registry's `auth-shell` item. The item could not be fetched without network access when this was built, so the signed-out frame (centered card, one real `h1`, the AGPL source link) is app code under `pnpm check:tokens`. Swap it for `shadcn add https://super-ai-components.vercel.app/r/auth-shell.json` when the registry is reachable, and move the file to `components/super-ai/`.
- The sign-up terms checkbox is a native `input type="checkbox"` with `accent-primary`: `base-nova` has no checkbox primitive installed and none is needed for one box.

## Billing pieces (Milestone 15)

Written by hand on the base-nova primitives, because the registry could not be fetched: `components/billing/plan-cards.tsx` (the four plan cards on `/pricing`, numbers read from `lib/billing/plans.ts`), `billing-buttons.tsx` (Upgrade and Manage billing), `return-poller.tsx` (the status line on `/settings/plan?checkout=done`) and `payment-banner.tsx` (the grace-period banner above the page content). They use `Card`, `Button` and semantic token classes only, and `LocalTime` for dates. Stripe's Checkout and Customer Portal are Stripe's own pages, reached by a plain navigation; no Stripe script loads on any page.

## Feed pieces (Milestone 16)

Written by hand on the base-nova primitives, because no registry item matches them: `components/feed/tracking-line.tsx` (one line under a tracked company: reader, last check, open and matching roles, the health in words, and Check now, Edit link and Stop tracking; "Open careers page" is a plain link styled with `buttonVariants`) and `components/feed/track-company-dialog.tsx` (the Track a company and Edit link dialog, one form on `FieldRow` and `Input`). Health is never colour alone: each state has its own sentence. They use semantic token classes only, `LocalTime` for times and `useAnnounce` for the live region.

## Feed redesign (2026-12-01)

The Feed as the look-and-feel draft's Feed artboard draws it, on the app's own data.

- `components/feed/feed-header.tsx`: the title, a line saying how many roles are new ("3 new roles to review." or "All caught up."), Mark all seen while any are new, and the view tabs (`DetailTabs`, sliding underline) with each view's count in its name. `loadFeed` reads every view's rows once and counts each view under the current filters, so a count matches what its tab shows.
- `components/feed/feed-filters.tsx`: the draft's quiet chip row: a search field on the fill tint (applies on Enter), dropdown chips for the score floor, the sources (several can be picked) and the grouping, toggle chips for the work modes and for jobs that miss your filters, and Clear all when anything differs from the defaults. Every choice is still a URL, so a filtered view can be bookmarked; the old Apply button is gone.
- `components/feed/feed-list.tsx`: no grey box around the list. A group heading is the company name as a link with no underline at rest (to the company page), its count, Snoozed until when snoozed, and the existing Actions menu (Snooze source, Mark group seen, Stop tracking). A marked slot waits for the company logo from `feat/companies-redesign`.
- `components/feed/item-row.tsx`: one wide borderless card per role (`rounded-well bg-card shadow-lift`, a surface step in dark), laid out like a job board's list (Nick, 2026-12-09): a head with the company's 56px logo tile (`CompanyLogo`, initials when there is no logo) beside the role title, with the company name under the title; a dot and "New" while unread (also in words, never colour alone); the company's one-line summary, clamped to two lines; the fact and fit chips (work mode, location, pay, size, industry, score with its band, or Scoring or Not scored, misses, On your board, Changed, Also on N sources, attribution); and a footer with the posted or found date. The title is the link that opens the job. Its actions (Add to board and Dismiss, Open job, Restore) show on hover and keyboard focus through `CARD_ACTIONS_CLASS`, or in a More menu on a touch screen. Hover deepens the shadow (`hover:shadow-lift-hover`) and never moves or resizes the card. The open role carries the primary ring. Only the title link draws a focus ring, so a focused card never shows two (design review N6).
- `components/feed/item-panel.tsx`: the Feed job, on `DetailFrame` (`components/detail-frame.tsx`) since 2026-12-09, in place of `FloatPanel`. It opens in one of three view modes: side overlay (the default), pop-up, or full screen at `/feed/<id>`. The header holds back, "Job 2 of 7", the `DetailModeSwitcher` (`components/detail-mode-switcher.tsx`, three icon buttons in a radio group named "Detail view mode"), Open original, a More menu with the same choice under "View as", and close. The choice is kept in the browser (`localStorage`, key `jobsmith-detail-mode`, `lib/feed/detail-mode.ts`). The main column has the logo and title, the fact chips, the fit result, your filters, the company, and the posting split into the sections it names itself (`lib/feed/posting-sections.ts`, `components/feed/posting-sections.tsx`: what you will do, what they look for, nice to have, benefits and so on), or one Posting section when it names none. The side column has Add to board or Open job page, Dismiss, the source, first seen, status and the posting link with Copy; it moves under the title when the panel is narrow. Opening it still marks the role seen and queues scoring.
- `components/detail-frame.tsx`: the frame behind the three modes. Pop-up is modal: centred over the scrim, at most 1200 by 890 (`detail-popup-size` in `app/globals.css`), focus kept inside, a click outside closes it. Side overlay is not modal: docked 12px off the top, right and bottom, 520 to 820 wide (`detail-overlay-size`), no scrim and no scroll lock, the list behind stays usable, and only close or Escape closes it. Full screen is a page, not a frame. On a phone every mode is the full-height modal sheet and the switcher is hidden (owner decision of 2026-12-01: on a phone, overlays go full screen). The company profile is still on `FloatPanel` (always modal, no modes); moving it to this frame is open.
- Feed's two switches, the status tabs (`DetailTabs`, `variant="boxed"`) and List / Map (`LayoutSwitch` in `feed-header.tsx`), use the app's one segmented look since 2026-12-09: a tinted track (`rounded-lg bg-surface-fill p-0.75`) with the chosen item raised on the card surface (`bg-card shadow-lift`, one surface step up and no shadow in dark). It is the same look as `components/segmented.ts`, `ModeTabs` and the view-mode switcher; no switch in the app uses a solid primary fill for its chosen item.
- `components/feed/feed-map.tsx`: a map pin deepens its shadow on hover and does not grow, the same rule as cards.
- Not built because the app does not hold it: a two-line posting preview on each card (the list query carries no posting text, on purpose), the time of the last check and "since your last visit" in the header line, the time of the next check in the empty state, and the company profile panel from a company name (it links to the company page for now).
