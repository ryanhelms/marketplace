#!/usr/bin/env node
// Vendors one built plugin from a source repo into a checkout of this
// marketplace, following the marketplace's rules (see README, "Vendoring"):
//
//   - the plugin's own vendor.json says how to build and test it and which
//     paths ship; build output is made in the source repo's CI and lands only
//     here, never committed in the source repo;
//   - plugin.json loses its "version": an explicit one pins consumers instead
//     of following commits (unless vendor.json sets "keepVersion": true, for a
//     plugin whose launcher pins its own version);
//   - plugins/<name>/.vendored-from records "v<version> <commit>", the source
//     release and commit, and is how a later run knows what is already here;
//   - marketplace.json gets the plugin's entry; metadata.version is never
//     touched here, because scripts/bump.mjs owns releases.
//
//   node scripts/vendor.mjs plan   --source <plugin dir> --marketplace <dir>
//       Prints key=value lines (name, version, action=vendor|skip, type=feat|fix)
//       for $GITHUB_OUTPUT. action is skip when .vendored-from already names
//       this version.
//   node scripts/vendor.mjs vendor --source <plugin dir> --marketplace <dir> --sha <commit> [--skip-build]
//       Builds and tests the plugin, copies its vendor.json output, strips the
//       version, writes .vendored-from, strict-validates the copy and upserts
//       its marketplace.json entry.
//
// The source plugin's version comes from its .claude-plugin/plugin.json.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2) + "\n");

function fail(msg) {
  console.error(`vendor: ${msg}`);
  process.exit(1);
}

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

function source(dir) {
  const manifestFile = join(dir, ".claude-plugin", "plugin.json");
  const specFile = join(dir, "vendor.json");
  if (!existsSync(manifestFile)) fail(`${manifestFile} not found`);
  if (!existsSync(specFile)) fail(`${specFile} not found`);
  const manifest = readJson(manifestFile);
  const spec = readJson(specFile);
  if (!manifest.name) fail(`${manifestFile} needs a name`);
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? "")) fail(`${manifestFile} needs a version like 1.2.3`);
  if (spec.enabled === false) fail(`${specFile} has "enabled": false`);
  const output = spec.output ?? [];
  if (!Array.isArray(output) || output.length === 0) fail(`${specFile} needs an "output" list`);
  for (const p of output) {
    if (p.startsWith("/") || p.split("/").includes("..")) fail(`output path "${p}" must stay inside the plugin`);
    if (p === "bin" || p.startsWith("bin/")) fail(`output path "${p}": claude.ai refuses plugins with a bin/ folder`);
  }
  return { manifest, spec, output };
}

/** The version already vendored, from .vendored-from ("v1.2.3 abc1234"), or null. */
function vendoredVersion(market, name) {
  const f = join(market, "plugins", name, ".vendored-from");
  if (!existsSync(f)) return null;
  const tag = readFileSync(f, "utf8").trim().split(/\s+/)[0] ?? "";
  const m = /^v?(\d+\.\d+\.\d+)/.exec(tag);
  return m ? m[1] : null;
}

/** feat for a new plugin or a minor/major bump, fix for a patch bump. */
function commitType(previous, version) {
  if (!previous) return "feat";
  const [a, b] = [previous, version].map((v) => v.split(".").map(Number));
  return a[0] !== b[0] || a[1] !== b[1] ? "feat" : "fix";
}

function plan(srcDir, market) {
  const { manifest } = source(srcDir);
  const previous = vendoredVersion(market, manifest.name);
  const action = previous === manifest.version ? "skip" : "vendor";
  console.log(`name=${manifest.name}`);
  console.log(`version=${manifest.version}`);
  console.log(`previous=${previous ?? ""}`);
  console.log(`action=${action}`);
  console.log(`type=${commitType(previous, manifest.version)}`);
}

function run(cmd, argv, cwd) {
  execFileSync(cmd, argv, { cwd, stdio: "inherit" });
}

function vendor(srcDir, market, sha, skipBuild) {
  const { manifest, spec, output } = source(srcDir);
  const name = manifest.name;
  if (!skipBuild) {
    if (spec.build) run("sh", ["-c", spec.build], srcDir);
    if (spec.test) run("sh", ["-c", spec.test], srcDir);
  }

  const destDir = join(market, "plugins", name);
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  const copied = [];
  for (const p of output) {
    const from = join(srcDir, p);
    if (!existsSync(from)) {
      console.log(`vendor: skip ${p} (not present)`);
      continue;
    }
    cpSync(from, join(destDir, p), { recursive: true, filter: (f) => !f.endsWith(".gitkeep") });
    copied.push(p);
  }
  if (!copied.includes(".claude-plugin")) fail("output must include .claude-plugin");

  // Validate while plugin.json still has its version: strict mode counts a
  // missing version as a warning, and the marketplace copy drops it below.
  run("claude", ["plugin", "validate", "--strict", destDir], market);

  const destManifest = join(destDir, ".claude-plugin", "plugin.json");
  const shipped = readJson(destManifest);
  if (!spec.keepVersion) delete shipped.version;
  writeJson(destManifest, shipped);
  writeFileSync(join(destDir, ".vendored-from"), `v${manifest.version} ${String(sha).slice(0, 7)}\n`);

  const mpFile = join(market, ".claude-plugin", "marketplace.json");
  const mp = readJson(mpFile);
  mp.plugins ??= [];
  const entry = { name, source: `./plugins/${name}`, description: manifest.description ?? "" };
  const i = mp.plugins.findIndex((p) => p.name === name);
  if (i >= 0) mp.plugins[i] = { ...mp.plugins[i], ...entry };
  else mp.plugins.push(entry);
  writeJson(mpFile, mp);

  console.log(`vendor: ${name} ${manifest.version} -> plugins/${name} (${copied.join(", ")})`);
}

const a = args(process.argv.slice(2));
const cmd = a._[0];
if (!a.source || !a.marketplace) fail("--source <plugin dir> and --marketplace <dir> are required");
const srcDir = resolve(a.source);
const market = resolve(a.marketplace);
if (!existsSync(join(market, ".claude-plugin", "marketplace.json"))) fail(`${market} is not a marketplace checkout`);

if (cmd === "plan") plan(srcDir, market);
else if (cmd === "vendor") {
  if (!a.sha || a.sha === true) fail("--sha <source commit> is required");
  vendor(srcDir, market, a.sha, Boolean(a["skip-build"]));
} else fail("usage: vendor.mjs plan|vendor --source <plugin dir> --marketplace <dir> [--sha <commit>] [--skip-build]");
