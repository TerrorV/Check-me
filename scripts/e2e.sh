#!/usr/bin/env bash
# End-to-end check (CM-037): builds Checkme.API and this client, starts the API on a temporary
# SQLite database and serves the built client on one origin with /api proxied to it, then runs the
# Playwright tests in e2e/ (two browser contexts on one list; an offline add arrives once; scanning with a fake camera).
# A second origin is Checkme.Gateway with accounts and test sign-in in front of the same API (CM-097) and of
# InventoryService with a database for each household (CM-100), which has photos recognised by RecognitionService with its
# fake engine: that looks at no photo and calls nobody (CM-111). A second engine of it asks e2e/fakeProvider.ts, which says
# what the first cannot: that a product is an item of the list with another name (CM-110), and what a receipt cost (CM-128).
# The first engine has a key of the installation, which it includes for households: two photos a month on the plan `free`,
# which every household here has (CM-113), and none in a further household of the same owner (`none`, CM-142).
# forecast.e2e.ts puts weeks of use and purchases into the database of its household, in CHECKME_E2E_PARTIES (CM-132).
# Everything runs on 127.0.0.1 and in a temporary directory; nothing talks to production.
#
# Environment (all optional):
#   CHECKME_API_DIR   Checkme.API checkout (default ../Checkme.API)
#   CHECKME_API_REF   git revision of it to build (default HEAD; "WORKTREE" builds the working tree)
#   INVENTORY_DIR     InventoryService checkout (default ../InventoryService), built from its HEAD; without one the
#                     tests of a household's inventory are skipped
#   RECOGNITION_DIR   RecognitionService checkout (default ../RecognitionService), built from its HEAD; without one, or
#                     without InventoryService, the tests that take a photo to a real service are skipped
#   BRAND             brand to build and test (default "default"); tests of a switched-off feature are skipped
#   CHECKME_E2E_KEEP  1 keeps the temporary directory (logs, database, traces) after the run
# Arguments go to Playwright, e.g. `scripts/e2e.sh accounts` runs only the files with that in their name.
# Exits non-zero when a step or a test fails; the API and preview logs are printed on failure.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"

api_dir="$(cd "${CHECKME_API_DIR:-../Checkme.API}" && pwd)"
api_ref="${CHECKME_API_REF:-HEAD}"
inventory_dir="${INVENTORY_DIR:-../InventoryService}"
if [[ ! -d "$inventory_dir" ]]; then
  echo "e2e: InventoryService is not checked out at $inventory_dir; the tests that need it are skipped" >&2
  inventory_dir=""
fi
recognition_dir="${RECOGNITION_DIR:-../RecognitionService}"
if [[ -z "$inventory_dir" || ! -d "$recognition_dir" ]]; then
  echo "e2e: no InventoryService, or no RecognitionService at $recognition_dir; the tests that need both are skipped" >&2
  recognition_dir=""
fi
work="$(mktemp -d "${TMPDIR:-/tmp}/checkme-e2e.XXXXXX")"
pids=()
status=1

cleanup() {
  for pid in "${pids[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  if [[ $status -ne 0 ]]; then
    for log in "$work"/api.log "$work"/provider.log "$work"/recognition.log "$work"/inventory.log "$work"/gateway.log "$work"/preview.log; do
      [[ -f "$log" ]] && { echo "---- $log (last 60 lines)" >&2; tail -n 60 "$log" >&2; }
    done
  fi
  if [[ "${CHECKME_E2E_KEEP:-0}" == 1 || $status -ne 0 ]]; then
    echo "e2e: kept $work" >&2
  else
    rm -rf "$work"
  fi
}
trap cleanup EXIT

free_port() {
  node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close();});'
}

wait_for() { # url, name, pid, more arguments for curl
  for _ in $(seq 1 120); do
    if curl -fsS -o /dev/null "${@:4}" "$1" 2>/dev/null; then
      return 0
    fi
    if ! kill -0 "$3" 2>/dev/null; then
      echo "e2e: $2 exited before it answered on $1" >&2
      return 1
    fi
    sleep 0.5
  done
  echo "e2e: $2 did not answer on $1 within 60 s" >&2
  return 1
}

echo "==> install"
if [[ ! -d node_modules ]]; then
  npm ci --no-audit --no-fund
fi
node node_modules/@playwright/test/cli.js install chromium

echo "==> build api ($api_dir @ $api_ref)"
# Built from a copy so the API checkout (where another agent may be working) gets no build output.
mkdir -p "$work/api-src"
if [[ "$api_ref" == WORKTREE ]]; then
  (cd "$api_dir" && git ls-files -z --cached --others --exclude-standard | tar --null -T - -cf -) | tar -xf - -C "$work/api-src"
else
  git -C "$api_dir" archive "$api_ref" | tar -xf - -C "$work/api-src"
fi
dotnet publish "$work/api-src/Checkme.API/Checkme.API.csproj" -c Release -o "$work/api-bin" --nologo -v quiet
dotnet publish "$work/api-src/Checkme.Gateway/Checkme.Gateway.csproj" -c Release -o "$work/gateway-bin" --nologo -v quiet

if [[ -n "$inventory_dir" ]]; then
  echo "==> build inventory ($inventory_dir @ HEAD)"
  mkdir -p "$work/inventory-src"
  git -C "$inventory_dir" archive HEAD | tar -xf - -C "$work/inventory-src"
  dotnet publish "$work/inventory-src/InventoryService/InventoryService.csproj" -c Release -o "$work/inventory-bin" --nologo -v quiet -p:WarningLevel=0 -p:NuGetAudit=false
fi

if [[ -n "$recognition_dir" ]]; then
  echo "==> build recognition ($recognition_dir @ HEAD)"
  mkdir -p "$work/recognition-src"
  git -C "$recognition_dir" archive HEAD | tar -xf - -C "$work/recognition-src"
  dotnet publish "$work/recognition-src/RecognitionService/RecognitionService.csproj" -c Release -o "$work/recognition-bin" --nologo -v quiet -p:NuGetAudit=false
fi

echo "==> build client"
# Empty VITE_API_BASE: the client calls its own origin (overrides .env.production's production URL).
vite="node_modules/vite/bin/vite.js"
VITE_API_BASE='' node "$vite" build --outDir "$work/dist" --emptyOutDir --logLevel warn
if grep -rqs 'azurewebsites' "$work/dist"; then
  echo "e2e: the build still points at the production API" >&2
  exit 1
fi

api_port="$(free_port)"
web_port="$(free_port)"
accounts_port="$(free_port)"
inventory_port="$(free_port)"
recognition_port="$(free_port)"
provider_port="$(free_port)"
api_url="http://127.0.0.1:$api_port"
web_url="http://127.0.0.1:$web_port"
accounts_url="http://127.0.0.1:$accounts_port"
inventory_url="http://127.0.0.1:$inventory_port"
recognition_url="http://127.0.0.1:$recognition_port"
provider_url="http://127.0.0.1:$provider_port"

echo "==> start api on $api_url (database $work/checkme.db)"
(
  cd "$work"
  ASPNETCORE_ENVIRONMENT=Production \
  ASPNETCORE_URLS="$api_url" \
  ConnectionStrings__Checkme="Data Source=$work/checkme.db" \
  RateLimiting__PermitLimit=100000 \
  exec dotnet "$work/api-bin/Checkme.API.dll"
) >"$work/api.log" 2>&1 &
pids+=($!)
wait_for "$api_url/health" api "${pids[-1]}"

echo "==> serve client on $web_url"
CHECKME_E2E_DIST="$work/dist" CHECKME_E2E_API="$api_url" \
  node "$vite" preview --config e2e/preview.config.ts --port "$web_port" >"$work/preview.log" 2>&1 &
pids+=($!)
wait_for "$web_url/" preview "${pids[-1]}"
# The proxy reaches the API on the client's origin.
curl -fsS -o /dev/null -X POST "$web_url/api/v2/lists" -H 'content-type: application/json' -d '{}' \
  || { echo "e2e: POST $web_url/api/v2/lists through the proxy failed" >&2; exit 1; }

recognition_key=""
if [[ -n "$recognition_dir" ]]; then
  echo "==> start the fake provider on $provider_url"
  node e2e/fakeProvider.ts "$provider_port" >"$work/provider.log" 2>&1 &
  pids+=($!)
  wait_for "$provider_url/" provider "${pids[-1]}"

  echo "==> start recognition on $recognition_url"
  recognition_key="e2e-key-of-the-recognition-service"
  mkdir -p "$work/recognition"
  (
    # The fake engine is allowed in Development only, and its settings file for that has one; here it wants a key as well.
    cd "$work/recognition-bin"
    ASPNETCORE_ENVIRONMENT=Development \
    ASPNETCORE_URLS="$recognition_url" \
    ConnectionStrings__Recognition="Data Source=$work/recognition/recognition.db" \
    KeyRing__Folder="$work/recognition-keys" \
    Access__ServiceKeys__inventory="$recognition_key" \
    Access__PartyManagers__0=inventory \
    Recognition__Engines__fake__NeedsKey=true \
    Recognition__Engines__fake__ApiKey=e2e-key-of-the-installation \
    Recognition__Included__Enabled=true \
    Recognition__Included__Modes__Item__Engine=fake Recognition__Included__Modes__Item__Model=fake \
    Recognition__Included__Modes__Receipt__Engine=fake Recognition__Included__Modes__Receipt__Model=fake \
    Recognition__Included__Modes__Cart__Engine=fake Recognition__Included__Modes__Cart__Model=fake \
    Recognition__Included__Modes__Shelf__Engine=fake Recognition__Included__Modes__Shelf__Model=fake \
    Recognition__Included__Plans__none=0 Recognition__Included__Plans__free=2 Recognition__Included__Plans__unlimited=unlimited \
    Recognition__Included__DefaultPlan=free \
    Recognition__Included__Total__Photos=unlimited Recognition__Included__Total__Cost=unlimited \
    Recognition__Engines__provider__Kind=openai-compatible \
    Recognition__Engines__provider__BaseUrl="$provider_url/v1" \
    Recognition__Engines__provider__Models__0=words \
    Recognition__Engines__provider__Models__1=receipt \
    exec dotnet "$work/recognition-bin/RecognitionService.dll"
  ) >"$work/recognition.log" 2>&1 &
  pids+=($!)
  wait_for "$recognition_url/health" recognition "${pids[-1]}"
fi

inventory_key=""
if [[ -n "$inventory_dir" ]]; then
  echo "==> start inventory on $inventory_url"
  inventory_key="e2e-key-of-the-inventory-service"
  (
    cd "$work"
    ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_URLS="$inventory_url" \
    Access__ApiKey="$inventory_key" \
    Parties__Folder="$work/parties" \
    Checkme__BaseUrl="$api_url" \
    Intake__PollInterval=00:00:01 \
    Recognition__ServiceUrl="${recognition_dir:+$recognition_url}" \
    Recognition__ServiceKey="$recognition_key" \
    exec dotnet "$work/inventory-bin/InventoryService.dll"
  ) >"$work/inventory.log" 2>&1 &
  pids+=($!)
  wait_for "$inventory_url/api/health" inventory "${pids[-1]}" -H "X-Api-Key: $inventory_key"
fi

echo "==> start gateway with accounts on $accounts_url"
(
  cd "$work"
  ASPNETCORE_ENVIRONMENT=Production \
  ASPNETCORE_URLS="$accounts_url" \
  Gateway__ClientRoot="$work/dist" \
  ReverseProxy__Clusters__checkme__Destinations__local__Address="$api_url/" \
  ReverseProxy__Clusters__inventory__Destinations__local__Address="$inventory_url/" \
  Accounts__InventoryApiKey="$inventory_key" \
  ConnectionStrings__Accounts="Data Source=$work/accounts.db" \
  Accounts__Enabled=true \
  Accounts__PublicOrigin="$accounts_url" \
  Accounts__AllowInsecureHttp=true \
  Accounts__TestSignIn=true \
  Accounts__StaffInventory=true \
  Accounts__DefaultPlan=free \
  Accounts__RateLimit__PermitLimit=100000 \
  exec dotnet "$work/gateway-bin/Checkme.Gateway.dll"
) >"$work/gateway.log" 2>&1 &
pids+=($!)
wait_for "$accounts_url/accounts/v1/providers" gateway "${pids[-1]}"

echo "==> playwright"
CHECKME_E2E_BASE_URL="$web_url" CHECKME_E2E_ACCOUNTS_URL="$accounts_url" CHECKME_E2E_INVENTORY="${inventory_dir:+1}" CHECKME_E2E_PARTIES="$work/parties" CHECKME_E2E_RECOGNITION="${recognition_dir:+1}" CHECKME_E2E_OUTPUT_DIR="$work/test-results" \
  node node_modules/@playwright/test/cli.js test --config "$root/playwright.config.ts" "$@"

status=0
echo "e2e.sh: OK"
