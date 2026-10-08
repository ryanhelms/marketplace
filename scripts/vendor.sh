#!/usr/bin/env bash
# Re-vendor built plugins into this marketplace from the sibling plugin repos. Local/manual.
# Copies every file the plugin repo tracks except its development files (scripts/, .githooks/,
# cliff.toml, build.map, .built-from, git metadata), so MCP and skill plugins vendor the same way.
# Usage: scripts/vendor.sh [plugin...]   (default: every plugin in marketplace.json)
set -euo pipefail
cd "$(dirname "$0")/.."
M="$PWD"
[ $# -gt 0 ] || set -- $(node -e 'console.log(require("./.claude-plugin/marketplace.json").plugins.map(p=>p.name).join(" "))')
for p in "$@"; do
  src="${PLUGINS_DIR:-$M/..}/$p-plugin"
  [ -f "$src/.claude-plugin/plugin.json" ] || { echo "missing $src/.claude-plugin/plugin.json" >&2; exit 1; }
  dst="$M/plugins/$p"; rm -rf "$dst"; mkdir -p "$dst"
  git -C "$src" ls-files -z | grep -zvE '^(scripts/|\.githooks/|cliff\.toml$|build\.map$|\.built-from$|\.git)' \
    | (cd "$src" && xargs -0 cp -p --parents -t "$dst")
  # Internal plugins carry no version: an explicit one pins consumers instead of following commits.
  node -e 'const f=process.argv[1],j=require(f);if("version" in j){delete j.version;require("fs").writeFileSync(f,JSON.stringify(j,null,2)+"\n")}' "$dst/.claude-plugin/plugin.json"
  echo "$(git -C "$src" describe --tags --always --dirty) $(git -C "$src" rev-parse --short HEAD)" > "$dst/.vendored-from"
  echo "vendored $p"
done
