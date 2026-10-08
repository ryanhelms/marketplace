#!/usr/bin/env node
// Print a plugin's CHANGELOG.md releases in (from, to] as markdown for the marketplace changelog,
// each release under "### <plugin> [x.y.z] - date" with its headings demoted one level.
// Usage: scripts/plugin-notes.mjs <plugin> <plugin CHANGELOG.md> <from vX.Y.Z or ""> <to vX.Y.Z>
import { readFileSync } from "node:fs";
const [plugin, file, from, to] = process.argv.slice(2);
const n = (v) => (v || "0.0.0").replace(/^v/, "").split(".").map(Number);
const cmp = (a, b) => { const [x, y] = [n(a), n(b)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const out = readFileSync(file, "utf8").split(/^(?=## \[)/m).slice(1)
  .filter((s) => { const v = s.match(/^## \[([^\]]+)\]/)[1]; return v !== "Unreleased" && (!from || cmp(v, from) > 0) && cmp(v, to) <= 0; })
  .map((s) => s.trim().replace(/^## \[/, `### ${plugin} [`).replace(/^### (?!\w+ \[)/gm, "#### "));
console.log(out.join("\n\n"));
