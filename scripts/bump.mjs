#!/usr/bin/env node
// Release from Conventional Commits since the last vX.Y.Z tag: pick the semver bump, prepend a
// CHANGELOG.md section, update the version file (if any), commit, tag and push.
// feat -> minor, fix/perf/revert -> patch, "!" or a "BREAKING CHANGE:" footer -> major; other types
// (chore, docs, refactor, test, build, ci, style) do not release on their own, but every commit is
// listed in the next release. Hand-written notes under "## [Unreleased]" move into the release.
// Version file: VERSION, else package.json, else .claude-plugin/marketplace.json (metadata.version).
// A plugin's plugin.json is never versioned: an explicit version pins consumers instead of following commits.
// Usage: scripts/bump.mjs [--dry-run] [--notes <file>]   (--notes: markdown appended to the release section)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
const die = (m) => { console.error(m); process.exit(1); };
const argv = process.argv.slice(2);
const dry = argv.includes("--dry-run");
const notesFile = argv.includes("--notes") ? argv[argv.indexOf("--notes") + 1] : "";
const notes = notesFile ? readFileSync(notesFile, "utf8").trim() : "";
const RE = /^(feat|fix|perf|refactor|docs|style|test|build|ci|chore|revert)(?:\(([a-z0-9._/-]+)\))?(!)?: (.+)$/;

if (git("status", "--porcelain")) die("uncommitted changes; commit them first");
if (!dry) git("pull", "--ff-only", "--quiet");
let last = "";
try { last = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*"); } catch { /* first release */ }

const log = git("log", "--no-merges", "--format=%h%x1f%s%x1f%b%x1e", last ? `${last}..HEAD` : "HEAD");
const sections = { "Breaking": [], "Added": [], "Fixed": [], "Changed": [], "Maintenance": [] };
let level = 0;
for (const rec of log.split("\x1e").map((r) => r.trim()).filter(Boolean)) {
  const [hash, subject, body = ""] = rec.split("\x1f");
  const m = subject.match(RE);
  if (!m) { console.warn(`skipping non-conventional commit ${hash} ${subject}`); continue; }
  const [, type, scope, bang, desc] = m;
  if (type === "chore" && scope === "release") continue;
  const line = `- ${scope ? `**${scope}:** ` : ""}${desc} (${hash})`;
  if (bang || /^BREAKING[ -]CHANGE:/m.test(body)) { level = 3; sections.Breaking.push(line); }
  else if (type === "feat") { level = Math.max(level, 2); sections.Added.push(line); }
  else if (type === "fix") { level = Math.max(level, 1); sections.Fixed.push(line); }
  else if (type === "perf" || type === "revert") { level = Math.max(level, 1); sections.Changed.push(line); }
  else sections[type === "refactor" ? "Changed" : "Maintenance"].push(line);
}
if (!level) { console.log(`nothing to release since ${last || "the first commit"} (no feat, fix, perf, revert or breaking commits)`); process.exit(0); }

const versionFile = ["VERSION", "package.json", ".claude-plugin/marketplace.json"].find(existsSync);
// JSON: first "version" is package.json's top level / marketplace.json's metadata. VERSION: the whole file.
const VER = versionFile === "VERSION" ? /^\s*(\S+)\s*$/ : /"version":\s*"([^"]+)"/;
const base = last ? last.slice(1) : (versionFile && readFileSync(versionFile, "utf8").match(VER)?.[1]) || "0.0.0";
let [maj, min, pat] = base.split(".").map(Number);
if (level === 3) [maj, min, pat] = [maj + 1, 0, 0];
else if (level === 2) [min, pat] = [min + 1, 0];
else pat += 1;
const next = `${maj}.${min}.${pat}`;

const HEADER = "# Changelog\n\nAll notable changes to this project are documented here. Versions follow\n" +
  "[Semantic Versioning](https://semver.org) and are derived from\n" +
  "[Conventional Commits](https://www.conventionalcommits.org) by `scripts/bump.mjs`.\n";
let cl = existsSync("CHANGELOG.md") ? readFileSync("CHANGELOG.md", "utf8") : HEADER;
// Hand-written [Unreleased] notes lead the release; the heading stays, emptied.
let unreleased = "";
cl = cl.replace(/^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m, (_, body) => { unreleased = body.trim(); return "## [Unreleased]\n\n"; });

const date = new Date().toISOString().slice(0, 10);
const section = [`## [${next}] - ${date}`, ...(unreleased ? [`\n${unreleased}`] : []),
  ...Object.entries(sections).filter(([, l]) => l.length).map(([h, l]) => `\n### ${h}\n\n${l.join("\n")}`),
  ...(notes ? [`\n${notes}`] : [])].join("\n") + "\n";
if (dry) { console.log(`${last || "(no tag)"} -> v${next}\n\n${section}`); process.exit(0); }

const at = cl.search(/^## (?!\[Unreleased\])/m);
writeFileSync("CHANGELOG.md", at < 0 ? `${cl.trimEnd()}\n\n${section}` : `${cl.slice(0, at)}${section}\n${cl.slice(at)}`);
const files = ["CHANGELOG.md"];
if (versionFile) {
  writeFileSync(versionFile, versionFile === "VERSION" ? `${next}\n` : readFileSync(versionFile, "utf8").replace(VER, `"version": "${next}"`));
  files.push(versionFile);
}

git("add", ...files);
git("commit", "--quiet", "-m", `chore(release): v${next}`);
git("tag", "-a", `v${next}`, "-m", `v${next}`);
git("push", "--quiet", "--follow-tags");
console.log(`released v${next}`);
