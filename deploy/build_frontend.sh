#!/usr/bin/env bash
# Build the React app and copy it into backend/spa so Django can serve it.
# Run this on your own machine (Node 18+) and commit backend/spa after changes.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/frontend"
npm ci
npm run build
rm -rf "$ROOT/backend/spa"
cp -r dist "$ROOT/backend/spa"
echo "Frontend copied to backend/spa"
