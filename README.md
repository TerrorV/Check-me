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
| `./scripts/check.sh` | install, API types up to date, lint, typecheck, test, build, PWA output (`scripts/check-pwa.mjs`); must exit 0 before a commit |

## Configuration

`VITE_API_BASE` is the API origin (e.g. `https://localhost:5001`), set in `.env.development` / `.env.production` or `.env.local`. Empty means the page's own origin.

## Structure

- `api/openapi-v2.json` - copy of the published contract (Checkme.API `docs/openapi-v2.json`); `check.sh` warns when the API repo's copy differs.
- `src/api/` - `schema.ts` (generated, do not edit) and `client.ts`, the typed v2 client (openapi-fetch).
- `src/store/` - `ListStore` interface the screens use; `applyOp` (local copy of the api-v2 op rules); `SyncedListStore`, the app's store: every action is an op applied locally and queued in IndexedDB (`localDb.ts`, database `checkme`), sent in order with retry and backoff, then the list catches up from `/changes` (`410`: full reload, outbox re-applied). `LiveUpdates` keeps the open list's event stream (`/events`) open: a newer `version` makes the store fetch changes; a failed stream reconnects with backoff (1 s .. 60 s, at once on `online`) and the store polls every 30 s until it delivers again. `MemoryListStore` backs component tests.
- `src/test/fakeServer.ts` - in-memory v2 API used by the store tests (offline, lost responses, injected errors, trimmed change log, fake event stream).
- `src/screens/` - function components: list screen (outstanding, add/search field, collapsible done section), edit dialog, open-list dialog.
- `src/pwa/` - installable app (vite-plugin-pwa, configured in `vite.config.ts`): the service worker precaches the app shell (`index.html`, scripts, icons, `manifest.webmanifest`), so the app starts offline and the lists come from IndexedDB; a new deploy waits until the user picks Reload in the "new version" prompt (`UpdatePrompt`), and an open page checks for one every hour. There is no service worker in `npm run dev`; a service worker needs HTTPS or `localhost`.
- `src/routing/` - share links `/#/l/{listId}` and the browser-local pointer to the last open list.
