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
