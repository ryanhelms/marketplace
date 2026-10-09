#!/usr/bin/env bash
# Build, release and deploy one plugin into this marketplace:
#  1. sync the release kit into the plugin repo;
#  2. scripts/build.sh there (rebuild from ../lab-infrastructure/mcp, commit if changed);
#  3. scripts/bump.mjs there if it has unreleased commits (plugin CHANGELOG.md, tag, push);
#  4. vendor it here and commit as fix/feat/feat! to match the plugin's patch/minor/major change,
#     with the plugin's release notes in the commit body;
#  5. scripts/bump.mjs here: the marketplace release, whose changelog renders those notes.
# Usage: scripts/deploy.sh <plugin>
#        scripts/deploy.sh --affected <lab-infrastructure commit>
#          deploys every plugin whose sources (its build.sh --sources) that commit touched; run by
#          lab-infrastructure's post-commit hook, which first needs the commit pushed.
set -euo pipefail
cd "$(dirname "$0")/.."
die() { echo "$*" >&2; exit 1; }
if [ "${1:-}" = --affected ]; then
  lab="${PLUGINS_DIR:-$PWD/..}/lab-infrastructure"; rev=$(git -C "$lab" rev-parse "${2:?usage: --affected <commit>}")
  changed=$(git -C "$lab" diff-tree --no-commit-id --name-only -r "$rev")
  for p in $(node -p 'require("./.claude-plugin/marketplace.json").plugins.map(p=>p.name).join(" ")'); do
    s="${PLUGINS_DIR:-$PWD/..}/$p-plugin"
    [ -x "$s/scripts/build.sh" ] || { echo "skip $p: $s not cloned"; continue; }
    hit=$("$s/scripts/build.sh" --sources | while read -r path; do grep -m1 -E "^${path//./\.}(/|$)" <<<"$changed" || true; done)
    [ -n "$hit" ] || continue
    git -C "$lab" push -q 2>/dev/null || true   # the plugin records this commit as its source
    echo "== $p: $(git -C "$lab" log -1 --format=%s "$rev")"
    "$0" "$p" || echo "$p: not deployed (see above)" >&2
  done
  exit 0
fi
p="${1:?usage: scripts/deploy.sh <plugin>}"
src="${PLUGINS_DIR:-$PWD/..}/$p-plugin"
node -e 'process.exit(require("./.claude-plugin/marketplace.json").plugins.some(x=>x.name===process.argv[1])?0:1)' "$p" \
  || die "$p is not in .claude-plugin/marketplace.json"
[ -z "$(git status --porcelain)" ] || die "marketplace has uncommitted changes; commit or stash them first"
[ -z "$(git -C "$src" status --porcelain)" ] || die "$src has uncommitted changes"
git pull --ff-only --quiet; git -C "$src" pull --ff-only --quiet

scripts/sync-kit.sh "$p-plugin"
"$src/scripts/build.sh"
tag() { git -C "$src" describe --exact-match --tags --match 'v[0-9]*.[0-9]*.[0-9]*' HEAD 2>/dev/null; }
tag >/dev/null || "$src/scripts/bump.mjs"
ver=$(tag) || { echo "$p: only non-releasing commits (chore, docs, ...) since its last release; nothing to deploy"; exit 0; }

prev=$(cut -d' ' -f1 "plugins/$p/.vendored-from" 2>/dev/null || true); prev=${prev%%-*}
scripts/vendor.sh "$p"
git add -A "plugins/$p"
git diff --cached --quiet && { echo "$p $ver already deployed"; exit 0; }

IFS=. read -r a b _ <<<"${prev#v}"; IFS=. read -r x y _ <<<"${ver#v}"
if [ -z "$prev" ]; then type="feat($p)"
elif [ "$x" != "$a" ]; then type="feat($p)!"
elif [ "$y" != "$b" ]; then type="feat($p)"
else type="fix($p)"; fi
# The plugin's own changelog entries for ${prev}..${ver}, flattened for the commit body.
notes=$(cd "$src" && npx -y git-cliff@2.14.2 ${prev:+$prev..$ver} --strip all \
  --body '{% for c in commits | sort(attribute="group") %}- {{ c.group | striptags | trim }}: {% if c.scope %}**{{ c.scope }}:** {% endif %}{{ c.message }} ({{ c.id | truncate(length=7, end="") }}, {{ version }})
{% if c.body and c.message is starting_with("build from ") %}{{ c.body | trim | indent(prefix="  ", first=true) }}
{% endif %}{% endfor %}' 2>/dev/null || true)
git commit -q -m "$type: deploy $p $ver" -m "$notes"
scripts/bump.mjs
echo "deployed $p $ver. Consumers: claude plugin update $p@ryanhelms, then restart."
