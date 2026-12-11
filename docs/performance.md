# Performance budgets

Jobsmith keeps a short list of budgets and measures them on every pull request and on every push to `main`. The numbers land in the job summary of the `perf` job (`.github/workflows/perf.yml`), and the job fails when a metric is over its budget.

## How it is measured

- Chromium only, on a production build served by `pnpm start`, with the database filled by `pnpm perf:seed` (one account, 60 active jobs across the seven columns).
- The CPU is slowed 4 times, the network is 10 Mbps down with 40 ms of latency, and upload is not limited (the spec gives no upload figure).
- Every surface is measured five times, each in a fresh browser context with nothing cached, and judged by the median of 5.
- A bytes budget fails on any overage. A timing budget fails when the median is more than 15% over, so one slow run in five does not fail a build. A KB here is 1,000 bytes.
- Run it yourself with `pnpm build && pnpm perf:seed && pnpm start`, then `APP_URL=http://localhost:3000 pnpm test:perf` in another terminal. Local numbers depend on your machine and are not the CI numbers.

## Budgets

Each row names the job that measures it. A row marked pending is in `tests/perf/budgets.json` already and is not measured until the work it needs has merged.

| Surface | Metric | Budget | Measured by |
| --- | --- | --- | --- |
| `board-cold-load` | `js-transferred` | 350 KB | `perf` job |
| `board-cold-load` | `lcp` | 2,000 ms | `perf` job |
| `board-cold-load` | `document-response` | 500 ms | `perf` job |
| `board-keyboard-move` | `column` | 130 ms | `perf` job |
| `board-keyboard-move` | `server-confirm` | 800 ms | `perf` job |
| `listen` | `js-transferred` | 160 KB | pending |
| `listen` | `first-audible-cached` | 300 ms | pending |
| `listen` | `first-audible-uncached` | 1,000 ms | pending |
| `listen` | `gap-600-error` | 100 ms | pending |
| `listen` | `gap-1400-error` | 100 ms | pending |
| `listen` | `longest-task` | 100 ms | pending |
| `image` | `size` | 400 MB | pending |
| `image` | `healthy` | 20,000 ms | pending |

Two board rows are ratcheted to what CI measured, so the job passes and still fails if the board gets heavier or slower: `js-transferred` 350 KB (measured 339 KB on 2026-12-10; the target is 220 KB) and `column` 130 ms (the median of nine moves ranged 66 to 140 ms across 14 CI runs on 2026-12-04, on commits that did not touch the board, so it is runner noise; a timing row fails above its budget plus 15 percent, 150 ms here; the target is 100 ms). Lower them as the bundle is cut.

`js-transferred` was 570 KB (measured 555 KB on 2026-12-01) until the board's client code stopped importing `lib/fit/card.ts` for its polling constants, which now live in `lib/fit/poll.ts`. That one import carried zod into the first load, through the stored-fit schema, and a browser polyfill of `node:crypto`, through the hard filters and `lib/intake/dedupe.ts`: about 216 KB between them. Client components import plain values and types only; schemas and `node:` modules stay on the server.

The Listen row waits for prep milestone 7 (the player), and its cached case for prep milestone 10. The image row waits for milestone 33 (the Dockerfile and `image.yml`), whose smoke script gains a `healthy` step that restarts the app on a migrated database and requires `healthy` within 20 seconds.

## What each metric means

- `js-transferred`: compressed bytes of every script the page loads, from the browser's network events.
- `lcp`: the last largest-contentful-paint entry after the page settles.
- `document-response`: time from the request starting to the first byte of the document.
- `column`: from the key press to the card showing in its new column.
- `server-confirm`: from the key press to the screen reader announcement that begins with "Moved", which is made once the server has confirmed the move.
