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
# src/inventory/schema.ts must be what `npm run gen:inventory-api` makes from api/inventory-swagger.json (CM-040).
npm run gen:inventory-api -- --check
inventory_swagger="../InventoryService/InventoryService.Client/swagger.json"
if [[ -f "$inventory_swagger" ]] && ! cmp -s "$inventory_swagger" api/inventory-swagger.json; then
  echo "warning: api/inventory-swagger.json differs from $inventory_swagger; update it in a task that adopts the new API" >&2
fi
echo "==> lint"
npm run lint
echo "==> typecheck"
npm run typecheck
echo "==> test"
# The tests run with the default brand (every feature on); they switch features off themselves.
BRAND= npm test
echo "==> build"
npm run build
echo "==> pwa output"
# The build must contain the web manifest and a service worker that precaches the app shell (CM-035).
node scripts/check-pwa.mjs dist
echo "==> brands"
# The default build, and builds of the home brand (CM-074) and the sample brand, must carry their own name, icons and
# colours only (CM-070) and only the features switched on: the sample brand has all of them off (CM-071).
node scripts/check-brand.mjs dist "${BRAND:-default}"
brand_dist="$(mktemp -d "${TMPDIR:-/tmp}/checkme-brand.XXXXXX")"
trap 'rm -rf "$brand_dist"' EXIT
for brand in domako sample; do
  BRAND="$brand" npm run build -- --outDir "$brand_dist" --emptyOutDir --logLevel error
  node scripts/check-pwa.mjs "$brand_dist"
  node scripts/check-brand.mjs "$brand_dist" "$brand"
done
echo "check.sh: OK"
