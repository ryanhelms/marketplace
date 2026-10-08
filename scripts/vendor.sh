#!/usr/bin/env bash
# Re-vendor the built plugins into this marketplace from the sibling plugin repos. Local/manual.
# Run each plugin's scripts/build.sh first so dist/ is current.
set -euo pipefail
cd "$(dirname "$0")/.."
M="$PWD"
for p in unifi firewalla; do
  src="${PLUGINS_DIR:-$M/..}/$p-plugin"
  [ -d "$src/dist" ] || { echo "missing $src/dist — run $src/scripts/build.sh first"; exit 1; }
  dst="$M/plugins/$p"; rm -rf "$dst"; mkdir -p "$dst"
  cp -r "$src/.claude-plugin" "$src/.mcp.json" "$src/dist" "$src/node_modules" "$src/registry" "$src/README.md" "$dst/"
  [ -d "$src/specs" ] && cp -r "$src/specs" "$dst/" || true
  echo "vendored $p"
done
echo "done. Commit and push the marketplace."
