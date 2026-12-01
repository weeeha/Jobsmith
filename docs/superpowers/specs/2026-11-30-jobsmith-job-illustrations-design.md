# Jobsmith Job Illustrations: design spec

- Date: 2026-11-30
- Status: draft for owner review
- Scope: a side feature, outside the eight numbered cycles. Builds on the Core spec, `docs/superpowers/specs/2026-09-18-jobsmith-core-design.md`, and reuses the fit-scoring pattern in `lib/fit/score-opportunity.ts`. If the Hosted beta spec (`2026-11-01-jobsmith-hosted-design.md`) has landed when this is built, its metering rules apply to the model runs here.
- Evidence: the style test in `~/ClaudeCode Projects/Test Pages/tests/2026-11-30-jobsmith-job-illustrations/` (15 images, 5 styles, 3 made-up jobs, plus a switcher mockup, `switcher.html`).

## TL;DR

- Every job page gets a wide illustrated header that shows the company's world with the user, a designer, standing in it: a robotics startup is a hill with a giant friendly robot and tiny robots in the grass, a film tooling company is a projector beam turning into a path through a violet sky.
- Two steps. A text model reads the posting and company once and writes a small `scene` (place, metaphor, scale, palette, mood, clothes). An image model turns scene plus style into a picture. The scene is stored, so changing style or regenerating never reads the posting again.
- Five styles behind a switcher: Storybook card (default), Comic panel, GPT generic, Editorial collage, Surrealist. Style is one swappable block of the prompt.
- The figure is the user. A user can upload one portrait in Settings, Your character; with none, a neutral stylized designer is drawn. The owner's reference is the portrait on vyhouski.com/about.
- Generation starts in the background when a job is added, the same way fit scoring does, and a style the user has not seen yet is generated the first time they pick it. Until an image exists, the header shows a drawn band in the scene's palette, so the page never waits.
- One milestone. Nothing here blocks or changes the pipeline.

## 1. Problem and goals

Every job page today opens with the same text header. After twenty jobs they blur together: the user remembers "the robotics one" or "the film tool", not "Senior Product Designer at a company I can't place". The data that tells jobs apart (domain, company size, tone of the posting) is in the database already but never shown as a picture.

### Goals

1. Recognize a job from its header at a glance, by domain and company size.
2. Make the search feel personal: the user sees themselves in each company's world.
3. Cost nothing in waiting: the page renders at once, with or without an image.
4. Let the user pick the look that suits them, without paying to regenerate scenes.

### Non-goals

Illustrations on board cards or the Companies page (later, see section 9), generating from the company's own branding or logo, animation, user-written prompts, sharing images outside the app, editing an image in place.

### Success criteria

- In the owner's real pipeline, he can name the company from the header alone for at least 8 of 10 jobs, picked at random.
- The job page's first render time is unchanged with illustrations on (no image work in the request).
- The same figure is recognizably the owner across three jobs and two styles when a portrait is set.
- Verified in Chrome and Safari, desktop and a 375 px phone viewport, light and dark.

## 2. Approach

### 2.1 Scene first, picture second

`describeScene` (a text model run through the existing `lib/ai` driver) takes the company (`name`, `industry`, `size`, `hq`), the job (`roleTitle`, `workMode`, `postingMd`) and returns:

```ts
type Scene = {
  place: string;      // "grassy hill at dawn beside a small garage lab"
  metaphor: string;   // "sits in the open palm of a friendly giant robot, sketching"
  scale: "solo" | "small" | "mid" | "large" | "huge";  // from company size
  palette: [string, string, string];                    // hex, from domain and mood
  mood: string;       // "scrappy, hands-on"
  outfit: string;     // "work apron over a hoodie"
  props: string;      // "notebook with a robot sketch"
};
```

Scale sets how big the world is: a garage for `solo`, a skyline for `huge`. The prompt for the image is assembled in code from four fixed blocks: scene, figure, style, frame ("very wide panorama, figure in the left third, calm empty area on the right, no text, no letters, no logos, no real landmarks"). Only the scene block varies by job and only the style block varies by style.

### 2.2 Styles

| Key | Name | Use |
|---|---|---|
| `card` | Storybook card | Default. Grainy flat gouache, warm saturated palette, one poetic idea. Strongest in the test. |
| `comic` | Comic panel | Ink outlines, halftone. Held the figure steadiest in the test. |
| `gpt` | GPT generic | Glossy and literal, reads instantly. |
| `collage` | Editorial collage | Torn paper and brush strokes, most room for the title. |
| `surreal` | Surrealist | Dream plains and floating objects. Its block says "no clocks", because without it every image had a melting clock. |

Style blocks live in one file, `lib/illustrate/styles.ts`, so tuning a style is one edit and a regenerate.

### 2.3 The figure

The figure is made in two steps, and the photo never reaches a scene prompt.

1. **Make my character** (Settings, once; Decision 3, 2026-12-01). The user uploads one photo; the browser crops it to a square and exports a 1024 px PNG; the server accepts PNG or JPEG up to 4 MB, because Vercel rejects larger request bodies. The image model draws one character sheet per style family from it (full body front, three-quarter, head and shoulders) in strong stylization: four sheets, `card`, `comic`, `surreal` and `gpt`, drawn at once, so a style never waits for its sheet. The user looks at all four and presses "Use these", or redoes one. Only then are the sheets accepted and the photo deleted. An unaccepted photo is deleted after 7 days. Scenes use only accepted sheets. Redo is possible only while the photo exists; after that, "Remove my character" and a new upload start over.
2. **Scenes** pass the sheet as the reference, with the figure block: "draw him exactly in that sheet's style, head about one seventh of body height, never enlarged, full body, about one third of the image height".

Why: passing the photo straight into scenes (first try, 2026-11-30) gave a photographic face pasted onto an illustrated body, an enlarged head, and whatever else was in the photo (the small robot on the owner's head). The owner called it creepy. A light-stylization sheet still came out photographic; the strong sheet kept the likeness through head shape, ears and smile, and three scenes drawn from it matched the style with normal proportions. A character sheet is drawn per style family: the `card` sheet serves `card` and `collage` (tested: the figure still matched); `comic`, `surreal` and `gpt` each have their own sheet. In the five-style test (2026-12-01) comic held the likeness best, and surreal and gpt drew the face more realistically but at normal size.

When the user has no character, the figure block describes a neutral designer. The figure always holds a prop tied to their role (wireframe tablet, sketchbook, component swatches), from `roleTitle` and `props`.

### Alternatives considered

- **Flat object still life** (domain objects on a palette): reliable, but turned into clip art and could not show the user.
- **Code-drawn pattern, no image model**: free and instant, but says little. Kept as the fallback band (section 4.3).
- **Copy each company's own visual style**: most expressive, too close to their branding, uneven. Rejected.
- **One illustration per company, shared by its jobs**: cheaper, but two roles at one company then look the same, and the outfit and props follow the role. Rejected for now; a company with many jobs may reuse its scene (open question 3).

## 3. Data model

Three new tables, one new opportunity column. Images are stored as `bytea` in the database, so there is no storage key.

```
job_illustration
  id              uuid pk
  user_id         text  fk user, cascade
  opportunity_id  uuid  fk (user_id, opportunity_id), cascade
  scene           jsonb null      -- Scene, null until describe_scene has run
  style           text            -- card | comic | gpt | collage | surreal
  status          text            -- pending | done | failed
  started_at      timestamptz     -- set on every claim and reclaim; a settle only lands when it matches
  image           bytea null
  model_id, error text null
  created_at, updated_at
  unique (opportunity_id, style); index (user_id, created_at)

user_character                    -- one sheet per style family (card | comic | surreal | gpt)
  user_id fk user cascade, family text, status, started_at, image bytea null, accepted boolean
  primary key (user_id, family)

user_character_photo              -- the source photo, kept only until the sheet is made
  user_id pk fk user cascade, image bytea, created_at

opportunity.illustration_style text null  -- the style this job shows; null means the user's default
profile.preferences.illustrationStyle     -- key in the existing jsonb, default 'card'
```

The character lives in `user_character`, one row per style family, instead of a `profile.character_key`, because `card` and `collage` share one sheet while `comic`, `surreal` and `gpt` each need their own to keep the face in style.

The scene is kept on every row of a job but written from one run; a row for a new style copies the scene from an existing row.

## 4. Behavior

### 4.1 When a job is added

After the job is created (the same place `after(() => scoreSafely(...))` runs in `app/(app)/board/actions.ts`), queue `illustrateSafely(opportunityId)` with `after()`. It writes a `pending` row for the user's default style, runs `describeScene`, then the image, then stores a webp (about 150 KB from the 1672x941 PNG) and marks the row `done`. It runs only when both a text model and an image driver are configured; otherwise nothing is written and the header shows the fallback band.

### 4.2 Switching style

A small "Style" control on the header (the five names, as in the mockup) sets `opportunity.illustration_style`. A style with a `done` row shows at once. A missing style creates a `pending` row from the stored scene and generates in the background; the fallback band shows meanwhile with a quiet "Drawing" note. A "Make this my default" link sets the user preference.

### 4.3 The fallback band

Drawn in code from `scene.palette` (or from a palette derived from the company name when there is no scene yet): soft horizontal bands and grain, no image model. It is what every job shows when illustrations are off, while one is drawing, and after a failure.

### 4.4 Regenerate and new scene

A menu on the header offers "Redraw" (same scene, same style, new image) and "New scene" (runs `describeScene` again and clears the other styles' images, which redraw on next view). Both are explicit user actions.

### 4.5 Layout

The image fills a 3.2:1 band (`object-fit: cover`, focus slightly above center). Company, role and meta sit on a solid card in the bottom right, in the app's surface colour, never on a gradient over the image. At phone widths the band becomes 16:9 and the card moves below it. The image has an alt text built from the scene ("Illustration: a designer sketching on a giant robot's palm on a grassy hill at dawn").

## 5. Architecture

- `lib/illustrate/scene.ts`: `describeScene(ai, input) -> Result<Scene>`, schema-checked; the fake driver returns a fixed scene per domain for tests and demo mode.
- `lib/illustrate/prompt.ts`: pure `buildPrompt(scene, style, figure) -> string`. Unit tested.
- `lib/illustrate/styles.ts`: the five style blocks.
- `lib/illustrate/driver.ts`: `ImageDriver { generate(prompt, refs[]) -> bytes }` with three drivers: `gateway` (AI SDK `generateImage` through AI Gateway, model set by env, zero data retention on), `local` (shells out to a configured command such as the owner's `codex-image.sh`; local dev only, never in a deployed build), `fake` (returns a fixture image). Off when unset, like `lib/ai`.
- `lib/illustrate/store.ts`: storage behind one interface; private Vercel Blob when deployed, a local folder under `.data/illustrations` in dev.
- `lib/illustrate/run.ts`: `illustrateSafely`, the only thing handed to `after()`, mirroring `scoreSafely`: a failed run changes only `status`, and a late run never overwrites a newer `done`.
- Images are served through an authenticated route, `/jobs/[slug]/illustration?style=`, that checks ownership and streams from storage. No public image URLs.

## 6. Error handling and limits

- Model refusal or moderation block: row `failed`, fallback band, "Redraw" available. No automatic retry.
- Real places: the frame block says "fictional city, no real landmarks"; in the test one skyline still came out as Hong Kong without it.
- At most one image run per job at a time, and a per-user cap per day (default 20, env) so a bulk import cannot run up cost.
- The bulk feed import (Feed cycle) does not illustrate automatically; those jobs draw on first open.

## 7. Privacy

The photo is the user's face. It is sent to the configured image driver to make the four character sheets (once for each, and again for each Redo), never to the text model, and never as a reference in a scene. It is stored privately only until the user presses "Use these" or 7 days pass, whichever comes first, and the character page shows whether it still exists. The sheets are stored privately and deleted with the account or from the character page with "Remove my character". The character page says plainly where the photo goes. Postings are sent to the text model as fit scoring already does.

## 8. Testing

- Unit: `buildPrompt` for each style and scale; scene schema validation; palette fallback.
- Integration with the fake drivers: add a job, the row goes `pending` then `done`; switch style creates a second row from the same scene; a failed run keeps the previous image.
- Browser: header at 1280 and 375 px, light and dark, Chrome and Safari; the page renders with no image, with a pending one and with a done one.
- Owner check: 10 of his real jobs drawn in `card`, plus two in `comic`, judged against the success criteria.

## 9. After this

Small square crops on board cards (needs a second, simpler composition), a company-level scene reused by its jobs, a sixth style chosen by the owner.

## 10. Open questions

1. Image driver for the deployed app: AI Gateway's image model bills per image (owner decides the model and the daily cap). Locally the owner can use his ChatGPT-plan `codex-image`. Owner.
2. Storage: Vercel Blob is new to this project. Confirm adding it, or store webp bytes in Postgres for the first version. Owner.
3. Should jobs at one company share a scene, with only outfit and props changing? Decide after seeing 10 real jobs.
4. Is the portrait feature worth building before the Hosted beta has other users, or is a single owner portrait in env enough for now? Owner.
5. Demo mode (`DEMO_MODE`): ship a fixed set of pre-made illustrations for the demo jobs, so the public demo shows the feature without spending. Assumed yes.

## Changelog

- 2026-11-30: first draft, after the five-style test.
- 2026-11-30: added what the portrait test showed (face crop, fully illustrated face).
- 2026-12-01: all five styles tested with per-style sheets; collage shares the card sheet.
- 2026-12-01: figure is now two steps (character sheet from the photo, scenes from the sheet) after the owner rejected photo-referenced scenes.
- 2026-12-01: Decision 3: Make my character draws all four family sheets at once from one photo; the photo is deleted when the user accepts them, or after 7 days.
