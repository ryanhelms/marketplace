#!/usr/bin/env bash
# Build this plugin's MCP bundle from lab-infrastructure/mcp and commit it if it changed.
# The commit takes the highest Conventional Commit type among the lab-infrastructure commits that
# touched this plugin's sources since the last build (.built-from), so scripts/bump.mjs releases it
# at the right level. Synced from marketplace/kit by scripts/sync-kit.sh: edit it there.
# Usage: scripts/build.sh   (LAB_MCP overrides ../lab-infrastructure/mcp)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
p=$(node -p 'require("./.claude-plugin/plugin.json").name')
LAB_MCP=$(cd "${LAB_MCP:-$ROOT/../lab-infrastructure/mcp}" 2>/dev/null && pwd) \
  || { echo "lab-infrastructure/mcp not found: clone ryanhelms/lab-infrastructure beside this repo or set LAB_MCP" >&2; exit 1; }
LAB=$(git -C "$LAB_MCP" rev-parse --show-toplevel)
[ -z "$(git status --porcelain)" ] || { echo "$p-plugin has uncommitted changes; commit them first" >&2; exit 1; }
[ -z "$(git -C "$LAB" status --porcelain -- mcp registry)" ] || { echo "$LAB has uncommitted mcp/registry changes; commit them first" >&2; exit 1; }

# Run esbuild from inside lab-infrastructure/mcp so bundle paths are relative and builds reproducible.
( cd "$LAB_MCP" && { [ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null; } \
  && npx -y esbuild@0.28.2 "src/$p/server.ts" --bundle --platform=node --format=esm --target=node18 \
    --external:undici --log-level=warning \
    --banner:js="import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" \
    --outfile="$ROOT/dist/server.mjs" )
rm -rf node_modules/undici; mkdir -p node_modules; cp -r "$LAB_MCP/node_modules/undici" node_modules/
if [ -d specs ]; then cp "$LAB_MCP"/specs/"$p"-*.openapi.json specs/; fi
for f in registry/services/*.json; do cp "$LAB/registry/services/${f##*/}" "$f"; done

src=$(git -C "$LAB" rev-parse --short HEAD); prev=$(cat .built-from 2>/dev/null || true)
echo "$src" > .built-from
if [ -z "$(git status --porcelain -- . ':!.built-from')" ]; then
  if [ -n "$prev" ]; then git checkout -q -- .built-from; echo "$p: build unchanged"; exit 0; fi
  git add .built-from && git commit -q -m "build: record lab-infrastructure@$src as the build source"
  echo "$p: build unchanged; recorded source $src"; exit 0
fi

subjects=$(git -C "$LAB" log --format=%s ${prev:+$prev..}HEAD -- "mcp/src/$p" mcp/src/shared mcp/package-lock.json mcp/specs registry/services)
if grep -qE '^[a-z]+(\([^)]*\))?!:' <<<"$subjects"; then type="feat($p)!"
elif grep -qE '^feat(\(|:)' <<<"$subjects"; then type="feat($p)"
else type="fix($p)"; fi
git add -A
git commit -q -m "$type: build from lab-infrastructure@$src (since ${prev:-the first build})" \
  -m "$(sed 's/^/- /' <<<"${subjects:-no source commits touched this plugin}")"
echo "$p: committed $(git log --oneline -1)"
