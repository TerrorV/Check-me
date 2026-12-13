#!/usr/bin/env bash
# Install, lint, typecheck, test and build the Check-me web client, then check the PWA output. Exits non-zero on the first failure.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> install"
npm ci --no-audit --no-fund
echo "==> api types"
# src/api/schema.ts must be what `npm run gen:api` makes from api/openapi-v2.json.
npm run gen:api -- --check
# api/openapi-v2.json is a copy of the published contract; warn (not fail) when the API repo moved on.
contract="../Checkme.API/docs/openapi-v2.json"
if [[ -f "$contract" ]] && ! cmp -s "$contract" api/openapi-v2.json; then
  echo "warning: api/openapi-v2.json differs from $contract; update it in a task that adopts the new contract" >&2
fi
echo "==> lint"
npm run lint
echo "==> typecheck"
npm run typecheck
echo "==> test"
npm test
echo "==> build"
npm run build
echo "==> pwa output"
# The build must contain the web manifest and a service worker that precaches the app shell (CM-035).
node scripts/check-pwa.mjs dist
echo "check.sh: OK"
