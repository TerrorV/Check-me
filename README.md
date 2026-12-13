# Check-me (web client)

React + TypeScript + Vite client for Checkme shared checklists. Plan, backlog and API contract live in the Checkme.API repo under `docs/`.

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Install exact dependencies (Node 24) |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest + Testing Library (jsdom) |
| `npm run build` | Production build into `dist/` |
| `npm run gen:api` | Regenerate `src/api/schema.ts` from `api/openapi-v2.json` |
| `./scripts/e2e.sh` (`npm run e2e`) | End-to-end check against the real API (see below); not part of `check.sh` |
| `./scripts/check.sh` | install, API types up to date, lint, typecheck, test, build, PWA output (`scripts/check-pwa.mjs`); must exit 0 before a commit |

## Configuration

`VITE_API_BASE` is the API origin (e.g. `https://localhost:5001`), set in `.env.development` / `.env.production` or `.env.local`. Empty means the page's own origin.

## End-to-end check

`./scripts/e2e.sh` needs .NET 10, `curl` and a Checkme.API checkout next to this repo (`CHECKME_API_DIR`). It builds the API from that checkout's `HEAD` (`CHECKME_API_REF`, or `WORKTREE` for uncommitted changes) in a temporary directory, starts it on `127.0.0.1` with a new SQLite database there, builds the client with an empty `VITE_API_BASE` and serves it with `vite preview` (`e2e/preview.config.ts`), proxying `/api` so client and API share one origin. Playwright (Chromium, installed on first run into `~/.cache/ms-playwright`) then runs `e2e/*.e2e.ts`: two browser contexts on one list, an add in one shows in the other, and an add made offline shows once in both and on the server after reconnecting and after a reload. It exits non-zero on failure and then prints the API and preview logs and keeps the temporary directory (traces under `test-results/`); `CHECKME_E2E_KEEP=1` keeps it after a pass too.

## Structure

- `api/openapi-v2.json` - copy of the published contract (Checkme.API `docs/openapi-v2.json`); `check.sh` warns when the API repo's copy differs.
- `src/api/` - `schema.ts` (generated, do not edit) and `client.ts`, the typed v2 client (openapi-fetch).
- `src/store/` - `ListStore` interface the screens use; `applyOp` (local copy of the api-v2 op rules); `SyncedListStore`, the app's store: every action is an op applied locally and queued in IndexedDB (`localDb.ts`, database `checkme`), sent in order with retry and backoff, then the list catches up from `/changes` (`410`: full reload, outbox re-applied). `LiveUpdates` keeps the open list's event stream (`/events`) open: a newer `version` makes the store fetch changes; a failed stream reconnects with backoff (1 s .. 60 s, at once on `online`) and the store polls every 30 s until it delivers again. `MemoryListStore` backs component tests.
- `e2e/` - Playwright tests run by `scripts/e2e.sh` (`playwright.config.ts`); named `*.e2e.ts` so Vitest leaves them alone.
- `src/test/fakeServer.ts` - in-memory v2 API used by the store tests (offline, lost responses, injected errors, trimmed change log, fake event stream).
- `src/screens/` - function components: list screen (outstanding, add/search field, collapsible done section), edit dialog, open-list dialog.
- `src/pwa/` - installable app (vite-plugin-pwa, configured in `vite.config.ts`): the service worker precaches the app shell (`index.html`, scripts, icons, `manifest.webmanifest`), so the app starts offline and the lists come from IndexedDB; a new deploy waits until the user picks Reload in the "new version" prompt (`UpdatePrompt`), and an open page checks for one every hour. There is no service worker in `npm run dev`; a service worker needs HTTPS or `localhost`.
- `src/routing/` - share links `/#/l/{listId}` and the browser-local pointer to the last open list.
