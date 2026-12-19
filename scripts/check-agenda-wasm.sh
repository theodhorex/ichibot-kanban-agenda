#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

mkdir -p node_modules/.cache
check_dir=$(mktemp -d "$PWD/node_modules/.cache/agenda-wasm.XXXXXX")
trap 'rm -rf -- "$check_dir"' EXIT
pnpm exec tsc --target ES2022 --module commonjs --esModuleInterop --skipLibCheck --strict \
  --outDir "$check_dir" app/db/agenda-dates.ts
node scripts/check-agenda-wasm.mjs "$check_dir" "$@"
