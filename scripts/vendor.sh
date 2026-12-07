#!/usr/bin/env bash
# Re-vendor built plugins into this marketplace from the sibling plugin repos. Local/manual.
# Copy tracked runtime files. A thin harness-router wrapper also needs its binary bootstrap
# and setup scripts; other top-level scripts belong to the plugin development kit.
# Usage: scripts/vendor.sh [plugin...]   (default: every plugin in marketplace.json)
set -euo pipefail
cd "$(dirname "$0")/.."
M="$PWD"
[ $# -gt 0 ] || set -- $(node -e 'console.log(require("./.claude-plugin/marketplace.json").plugins.map(p=>p.name).join(" "))')
for p in "$@"; do
  # Existing marketplace-native plugins have no external source receipt.
  if [ -f "$M/plugins/$p/.claude-plugin/plugin.json" ] && [ ! -f "$M/plugins/$p/.vendored-from" ]; then
    echo "skip $p: maintained in this marketplace"
    continue
  fi
  src="${PLUGINS_DIR:-$M/..}/$p-plugin"
  [ -f "$src/.claude-plugin/plugin.json" ] || { echo "missing $src/.claude-plugin/plugin.json" >&2; exit 1; }
  dst="$M/plugins/$p"
  stage=$(mktemp -d "$M/plugins/.vendor-$p.XXXXXXXX")
  cleanup() {
    if [ -d "$stage/previous" ] && [ ! -e "$dst" ]; then mv "$stage/previous" "$dst"; fi
    rm -rf "$stage"
  }
  trap cleanup EXIT
  mkdir "$stage/plugin"
  {
    git -C "$src" ls-files -z -- . ':(exclude)scripts' ':(exclude).git*' \
      ':(exclude)cliff.toml' ':(exclude)build.map' ':(exclude).built-from'
    if [ -f "$src/vendor/checksums.json" ] && [ -f "$src/scripts/ensure-binary.sh" ]; then
      git -C "$src" ls-files -z -- scripts/ensure-binary.sh scripts/ensure-binary.ps1 \
        scripts/probe.sh scripts/connectivity.sh scripts/calibrate.sh
    fi
  } | tar -C "$src" --no-recursion --null -T - -cf - | tar -C "$stage/plugin" -xpf -
  # Internal plugins carry no version: an explicit one pins consumers instead of following commits.
  node -e 'const f=process.argv[1],j=require(f);if("version" in j){delete j.version;require("fs").writeFileSync(f,JSON.stringify(j,null,2)+"\n")}' "$stage/plugin/.claude-plugin/plugin.json"
  echo "$(git -C "$src" describe --tags --always --dirty) $(git -C "$src" rev-parse --short HEAD)" > "$stage/plugin/.vendored-from"
  if [ -e "$dst" ]; then mv "$dst" "$stage/previous"; fi
  mv "$stage/plugin" "$dst"
  cleanup
  trap - EXIT
  echo "vendored $p"
done
