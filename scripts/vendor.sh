#!/usr/bin/env bash
# Re-vendor built plugins into this marketplace from the sibling plugin repos. Local/manual.
# Usage: scripts/vendor.sh [plugin...]   (default: every plugin in marketplace.json)
# Run each plugin's scripts/build.sh first so dist/ is current.
set -euo pipefail
cd "$(dirname "$0")/.."
M="$PWD"
[ $# -gt 0 ] || set -- $(node -e 'console.log(require("./.claude-plugin/marketplace.json").plugins.map(p=>p.name).join(" "))')
for p in "$@"; do
  src="${PLUGINS_DIR:-$M/..}/$p-plugin"
  [ -d "$src/dist" ] || { echo "missing $src/dist — run $src/scripts/build.sh first"; exit 1; }
  dst="$M/plugins/$p"; rm -rf "$dst"; mkdir -p "$dst"
  cp -r "$src/.claude-plugin" "$src/.mcp.json" "$src/dist" "$src/node_modules" "$src/registry" "$src/README.md" "$dst/"
  for f in specs CHANGELOG.md; do [ -e "$src/$f" ] && cp -r "$src/$f" "$dst/" || true; done
  # Internal plugins carry no version: an explicit one pins consumers instead of following commits.
  node -e 'const f=process.argv[1],j=require(f);if("version" in j){delete j.version;require("fs").writeFileSync(f,JSON.stringify(j,null,2)+"\n")}' "$dst/.claude-plugin/plugin.json"
  echo "$(git -C "$src" describe --tags --always --dirty) $(git -C "$src" rev-parse --short HEAD)" > "$dst/.vendored-from"
  echo "vendored $p"
done
