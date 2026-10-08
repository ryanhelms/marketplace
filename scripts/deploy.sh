#!/usr/bin/env bash
# Deploy one plugin: release it if it has unreleased commits (its scripts/bump.mjs writes the plugin's
# CHANGELOG.md and tags it), re-vendor it, commit with a Conventional Commit type matching the plugin's
# semver change, then release the marketplace with the plugin's changelog merged into its own.
# Usage: scripts/deploy.sh <plugin>
set -euo pipefail
cd "$(dirname "$0")/.."
die() { echo "$*" >&2; exit 1; }
p="${1:?usage: scripts/deploy.sh <plugin>}"
src="${PLUGINS_DIR:-$PWD/..}/$p-plugin"
node -e 'process.exit(require("./.claude-plugin/marketplace.json").plugins.some(x=>x.name===process.argv[1])?0:1)' "$p" \
  || die "$p is not in .claude-plugin/marketplace.json"
[ -z "$(git status --porcelain)" ] || die "marketplace has uncommitted changes; commit or stash them first"
[ -z "$(git -C "$src" status --porcelain)" ] || die "$src has uncommitted changes"
git pull --ff-only --quiet
tag() { git -C "$src" describe --exact-match --tags --match 'v[0-9]*.[0-9]*.[0-9]*' HEAD 2>/dev/null; }
tag >/dev/null || "$src/scripts/bump.mjs"
ver=$(tag) || die "$p-plugin has only non-releasing commits (chore, docs, ...) since its last release; nothing to deploy"

prev=$(cut -d' ' -f1 "plugins/$p/.vendored-from" 2>/dev/null || true); prev=${prev%%-*}
scripts/vendor.sh "$p"
git add -A "plugins/$p"
git diff --cached --quiet && { echo "$p $ver already deployed"; exit 0; }

# The plugin's semver change decides the marketplace commit type, so bump.mjs releases accordingly.
IFS=. read -r a b _ <<<"${prev#v}"; IFS=. read -r x y _ <<<"${ver#v}"
if [ -z "$prev" ]; then type="feat($p)"
elif [ "$x" != "$a" ]; then type="feat($p)!"
elif [ "$y" != "$b" ]; then type="feat($p)"
else type="fix($p)"; fi
git commit -q -m "$type: deploy $p $ver" -m "Vendored from $p-plugin@$(git -C "$src" rev-parse --short HEAD) (was ${prev:-not deployed})."
notes=$(mktemp); trap 'rm -f "$notes"' EXIT
scripts/plugin-notes.mjs "$p" "$src/CHANGELOG.md" "$prev" "$ver" > "$notes"
scripts/bump.mjs --notes "$notes"
echo "deployed $p $ver. Consumers: claude plugin update $p@ryanhelms, then restart."
