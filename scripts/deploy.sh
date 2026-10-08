#!/usr/bin/env bash
# Deploy one vendored plugin: re-vendor it, add a CHANGELOG.md entry, commit and push the marketplace.
# Usage: scripts/deploy.sh <plugin> ["changelog message"]
# The message defaults to the plugin repo's last commit subject. Consumers pick it up by commit SHA.
set -euo pipefail
cd "$(dirname "$0")/.."
p="${1:?usage: scripts/deploy.sh <plugin> [message]}"
src="${PLUGINS_DIR:-$PWD/..}/$p-plugin"
node -e 'process.exit(require("./.claude-plugin/marketplace.json").plugins.some(x=>x.name===process.argv[1])?0:1)' "$p" \
  || { echo "$p is not in .claude-plugin/marketplace.json"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "marketplace has uncommitted changes; commit or stash them first"; exit 1; }
[ -z "$(git -C "$src" status --porcelain)" ] || { echo "$src has uncommitted changes; commit them so the changelog SHA is real"; exit 1; }
git pull --ff-only --quiet

scripts/vendor.sh "$p"
git add -A "plugins/$p"
git diff --cached --quiet && { echo "$p unchanged; nothing to deploy"; exit 0; }

sha=$(git -C "$src" rev-parse --short HEAD)
msg="${2:-$(git -C "$src" log -1 --format=%s)}"
entry="- **$p**: $msg (\`$p-plugin@$sha\`)"
day="## $(date +%F)"
# ponytail: entries grouped under a dated heading; consumers version by commit SHA, so no semver here.
if grep -qxF "$day" CHANGELOG.md; then
  awk -v d="$day" -v e="$entry" '{print} $0==d{getline; print; print e}' CHANGELOG.md > CHANGELOG.md.tmp
else
  awk -v d="$day" -v e="$entry" '!done && /^## /{print d"\n\n"e"\n"; done=1} {print}' CHANGELOG.md > CHANGELOG.md.tmp
fi
mv CHANGELOG.md.tmp CHANGELOG.md
git add CHANGELOG.md
git commit -q -m "deploy($p): $msg" -m "Vendored from $p-plugin@$sha."
git push -q
echo "deployed $p ($p-plugin@$sha) -> $(git rev-parse --short HEAD). Consumers: claude plugin update $p@ryanhelms"
