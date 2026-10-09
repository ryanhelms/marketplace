#!/usr/bin/env bash
# Build this plugin from lab-infrastructure and commit it if it changed.
#  - MCP plugins (.mcp.json): bundle mcp/src/<plugin>/server.ts, plus undici, specs and registry files.
#  - build.map (any plugin): one "<lab-infrastructure path> <plugin path>" pair per line, copied as is.
# The commit takes the highest Conventional Commit type among the lab-infrastructure commits that
# touched those sources since the last build (.built-from), so scripts/bump.mjs releases it at the
# right level. Synced from marketplace/kit by scripts/sync-kit.sh: edit it there.
# Usage: scripts/build.sh [--sources]   (--sources: print the lab-infrastructure paths it builds from)
# LAB_INFRA overrides ../lab-infrastructure.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
p=$(node -p 'require("./.claude-plugin/plugin.json").name')
sources=()
[ -f .mcp.json ] && sources+=("mcp/src/$p" mcp/src/shared mcp/package-lock.json mcp/specs registry/services)
[ -f build.map ] && while read -r from _; do [ -n "$from" ] && [ "${from:0:1}" != "#" ] && sources+=("$from"); done < build.map
[ ${#sources[@]} -gt 0 ] || { echo "$p: nothing to build (no .mcp.json or build.map)" >&2; exit 1; }
if [ "${1:-}" = --sources ]; then printf '%s\n' "${sources[@]}"; exit 0; fi
LAB=$(cd "${LAB_INFRA:-$ROOT/../lab-infrastructure}" 2>/dev/null && pwd) \
  || { echo "lab-infrastructure not found: clone ryanhelms/lab-infrastructure beside this repo or set LAB_INFRA" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "$p-plugin has uncommitted changes; commit them first" >&2; exit 1; }
[ -z "$(git -C "$LAB" status --porcelain -- "${sources[@]}")" ] || { echo "$LAB has uncommitted changes to $p's sources; commit them first" >&2; exit 1; }

if [ -f .mcp.json ]; then
  # Run esbuild from inside lab-infrastructure/mcp so bundle paths are relative and builds reproducible.
  ( cd "$LAB/mcp" && { [ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null; } \
    && npx -y esbuild@0.28.2 "src/$p/server.ts" --bundle --platform=node --format=esm --target=node18 \
      --external:undici --log-level=warning \
      --banner:js="import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" \
      --outfile="$ROOT/dist/server.mjs" )
  rm -rf node_modules/undici; mkdir -p node_modules; cp -r "$LAB/mcp/node_modules/undici" node_modules/
  if [ -d specs ]; then cp "$LAB/mcp/specs/$p"-*.openapi.json specs/; fi
  for f in registry/services/*.json; do cp "$LAB/registry/services/${f##*/}" "$f"; done
fi
if [ -f build.map ]; then
  while read -r from to; do
    [ -n "$from" ] && [ "${from:0:1}" != "#" ] || continue
    if [ -d "$LAB/$from" ]; then rm -rf "$to"; mkdir -p "$to"; cp -pR "$LAB/$from/." "$to/"  # a folder: mirror it
    else mkdir -p "$(dirname "$to")"; cp -p "$LAB/$from" "$to"; fi
  done < build.map
fi

src=$(git -C "$LAB" rev-parse --short HEAD); prev=$(cat .built-from 2>/dev/null || true)
echo "$src" > .built-from
if [ -z "$(git status --porcelain -- . ':!.built-from')" ]; then
  if [ -n "$prev" ]; then git checkout -q -- .built-from; echo "$p: build unchanged"; exit 0; fi
  git add .built-from && git commit -q -m "build: record lab-infrastructure@$src as the build source"
  echo "$p: build unchanged; recorded source $src"; exit 0
fi

subjects=$(git -C "$LAB" log --format=%s ${prev:+$prev..}HEAD -- "${sources[@]}")
if grep -qE '^[a-z]+(\([^)]*\))?!:' <<<"$subjects"; then type="feat($p)!"
elif grep -qE '^feat(\(|:)' <<<"$subjects" || [ -z "$prev" ]; then type="feat($p)"
else type="fix($p)"; fi
git add -A
git commit -q -m "$type: build from lab-infrastructure@$src (since ${prev:-the first build})" \
  -m "$(sed 's/^/- /' <<<"${subjects:-no source commits touched this plugin}")"
echo "$p: committed $(git log --oneline -1)"
