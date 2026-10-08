#!/usr/bin/env bash
# Copy the release kit (kit/) into every lab repo so all of them commit, version, changelog and build
# the same way, then commit and push each repo where it changed. Edit the kit here, never a copy.
# Usage: scripts/sync-kit.sh [repo...]
#   default: marketplace, every <plugin>-plugin in marketplace.json, lab-infrastructure, lab
# Sibling repos live beside this one (override with PLUGINS_DIR).
set -euo pipefail
cd "$(dirname "$0")/.."
M="$PWD"; P="${PLUGINS_DIR:-$M/..}"
[ $# -gt 0 ] || set -- marketplace $(node -p 'require("./.claude-plugin/marketplace.json").plugins.map(p=>p.name+"-plugin").join(" ")') lab-infrastructure lab
for r in "$@"; do
  d="$P/$r"; [ "$r" = marketplace ] && d="$M"
  [ -d "$d/.git" ] || { echo "skip $r: not cloned at $d"; continue; }
  mkdir -p "$d/scripts" "$d/.githooks"
  install -m 755 kit/bump.mjs "$d/scripts/bump.mjs"
  install -m 755 kit/commit-msg "$d/.githooks/commit-msg"
  install -m 755 kit/post-commit "$d/.githooks/post-commit"
  install -m 644 kit/cliff.toml "$d/cliff.toml"
  files=(scripts/bump.mjs .githooks/commit-msg .githooks/post-commit cliff.toml)
  if [ -f "$d/.claude-plugin/plugin.json" ]; then install -m 755 kit/build.sh "$d/scripts/build.sh"; files+=(scripts/build.sh); fi
  # README: replace (or append) the "## Commits and releases" section with kit/RELEASING.md.
  node -e 'const fs=require("fs"),[f,k]=process.argv.slice(1),s=fs.existsSync(f)?fs.readFileSync(f,"utf8"):"",t=fs.readFileSync(k,"utf8").trim();
    const re=/^## Commits and releases\n[\s\S]*?(?=^## |(?![\s\S]))/m;
    fs.writeFileSync(f, re.test(s) ? s.replace(re, t+"\n\n").trimEnd()+"\n" : s.trimEnd()+"\n\n"+t+"\n")' "$d/README.md" kit/RELEASING.md
  files+=(README.md)
  # CHANGELOG.md: the kit header (from cliff.toml), an [Unreleased] section, a blank line after headings.
  node -e 'const fs=require("fs"),[f,k]=process.argv.slice(1);
    const head=fs.readFileSync(k,"utf8").match(/^header = """\n([\s\S]*?)"""/m)[1].replace(/## \[Unreleased\]\s*$/,"").trimEnd();
    let s=fs.existsSync(f)?fs.readFileSync(f,"utf8"):"";const i=s.search(/^## /m);let rest=i<0?"":s.slice(i);
    if(!/^## \[Unreleased\]/m.test(rest)) rest="## [Unreleased]\n\n"+rest;
    rest=rest.replace(/^(#{2,4} .+)\n(?=[^\n])/gm,"$1\n\n");
    fs.writeFileSync(f,head+"\n\n"+rest.trimEnd()+"\n")' "$d/CHANGELOG.md" kit/cliff.toml
  files+=(CHANGELOG.md)
  git -C "$d" config core.hooksPath .githooks
  git -C "$d" rm -rq --cached --ignore-unmatch scripts/git-hooks; rm -rf "$d/scripts/git-hooks"
  git -C "$d" add "${files[@]}"
  if git -C "$d" diff --cached --quiet; then echo "$r: kit up to date"; continue; fi
  git -C "$d" commit -q -m "build: sync release kit from marketplace" -m "Kit: marketplace@$(git -C "$M" rev-parse --short HEAD)"
  git -C "$d" push -q
  echo "$r: kit synced"
done
