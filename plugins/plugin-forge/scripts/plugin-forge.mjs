#!/usr/bin/env node
// plugin-forge CLI and stdio MCP server entrypoint (zero external dependencies).
import { addSite, initPlugin } from '../lib/scaffold.mjs';
import { bumpVersion } from '../lib/version.mjs';
import { auditPlugin, deployPlan } from '../lib/audit.mjs';
import { syncDeps, syncRules } from '../lib/sync.mjs';
import { serveMcp } from '../lib/mcp.mjs';

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (!tok.startsWith('--')) {
      positionals.push(tok);
      continue;
    }
    const eq = tok.indexOf('=');
    if (eq !== -1) {
      flags[tok.slice(2, eq)] = tok.slice(eq + 1);
    } else {
      const key = tok.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else {
        flags[key] = next;
        i += 1;
      }
    }
  }
  return { positionals, flags };
}

function out(result) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result?.ok === false) process.exitCode = 1;
}

function usage() {
  process.stdout.write(
    [
      'plugin-forge — multi-harness plugin scaffolding, Cloudflare website, rulebook, and release toolkit',
      '',
      'Usage:',
      '  plugin-forge mcp',
      '  plugin-forge init <dir> --name <slug> [--display-name <title>] [--description <text>] [--custom-domain <host>] [--no-site] [--no-rulebook] [--dry-run]',
      '  plugin-forge add-site [--repo <dir>] [--custom-domain <host>] [--worker-name <name>] [--overwrite] [--no-rulebook] [--dry-run]',
      '  plugin-forge bump <patch|minor|major|X.Y.Z> [--repo <dir>] [--note <text>] [--dry-run]',
      '  plugin-forge audit [--repo <dir>] [--validate]',
      '  plugin-forge sync-rules [--repo <dir>] [--check] [--fetch]',
      '  plugin-forge sync-deps [--repo <dir>] [--dirs ".,site"] [--dry-run]',
      '  plugin-forge deploy-plan [--repo <dir>]',
      '',
    ].join('\n'),
  );
}

const [cmd, ...rest] = process.argv.slice(2);
const { positionals, flags } = parseArgs(rest);

if (!cmd || cmd === 'help' || cmd === '--help') {
  usage();
} else if (cmd === 'mcp') {
  serveMcp();
} else if (cmd === 'init') {
  const dir = positionals[0] || flags.dir;
  if (!dir) {
    console.error('Usage: plugin-forge init <dir> --name <slug>');
    process.exit(1);
  }
  out(
    initPlugin({
      targetDir: dir,
      name: flags.name,
      displayName: flags['display-name'],
      description: flags.description,
      author: flags.author,
      customDomain: flags['custom-domain'] || '',
      withSite: !flags['no-site'],
      withRulebook: !flags['no-rulebook'],
      dryRun: Boolean(flags['dry-run']),
    }),
  );
} else if (cmd === 'add-site') {
  out(
    addSite({
      repoDir: flags.repo || positionals[0] || process.cwd(),
      customDomain: flags['custom-domain'] || '',
      workerName: flags['worker-name'] || '',
      overwrite: Boolean(flags.overwrite),
      withRulebook: !flags['no-rulebook'],
      dryRun: Boolean(flags['dry-run']),
    }),
  );
} else if (cmd === 'bump') {
  const bump = positionals[0] || flags.bump;
  if (!bump) {
    console.error('Usage: plugin-forge bump <patch|minor|major|X.Y.Z>');
    process.exit(1);
  }
  out(
    bumpVersion({
      repoDir: flags.repo || process.cwd(),
      bump,
      releaseNote: flags.note || '',
      dryRun: Boolean(flags['dry-run']),
    }),
  );
} else if (cmd === 'audit') {
  out(
    auditPlugin({
      repoDir: flags.repo || positionals[0] || process.cwd(),
      runValidate: Boolean(flags.validate),
    }),
  );
} else if (cmd === 'sync-rules') {
  out(
    syncRules({
      repoDir: flags.repo || positionals[0] || process.cwd(),
      check: Boolean(flags.check),
      fetch: Boolean(flags.fetch),
    }),
  );
} else if (cmd === 'sync-deps') {
  const dirs = flags.dirs ? String(flags.dirs).split(',').map((s) => s.trim()).filter(Boolean) : ['.', 'site'];
  out(
    syncDeps({
      repoDir: flags.repo || positionals[0] || process.cwd(),
      dirs,
      dryRun: Boolean(flags['dry-run']),
    }),
  );
} else if (cmd === 'deploy-plan') {
  out(deployPlan({ repoDir: flags.repo || positionals[0] || process.cwd() }));
} else {
  console.error(`Unknown command: ${cmd}`);
  usage();
  process.exit(1);
}
