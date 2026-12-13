#!/usr/bin/env bash
# Install, lint, typecheck, test and build the Check-me web client. Exits non-zero on the first failure.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> install"
npm ci --no-audit --no-fund
echo "==> lint"
npm run lint
echo "==> typecheck"
npm run typecheck
echo "==> test"
npm test
echo "==> build"
npm run build
echo "check.sh: OK"
