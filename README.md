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
| `./scripts/check.sh` | install, lint, typecheck, test, build; must exit 0 before a commit |

## Configuration

`VITE_API_BASE` is the API origin (e.g. `https://localhost:5001`), set in `.env.development` / `.env.production` or `.env.local`. Empty means the page's own origin.

## Structure

- `src/store/` - `ListStore` interface the screens use, `applyOp` (local copy of the api-v2 op rules) and `MemoryListStore`. Until CM-032 the app runs on the in-memory store, so lists do not survive a reload.
- `src/screens/` - function components: list screen (outstanding, add/search field, collapsible done section), edit dialog, open-list dialog.
- `src/routing/` - share links `/#/l/{listId}` and the browser-local pointer to the last open list.
