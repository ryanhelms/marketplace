#!/usr/bin/env node
// Rulebook CLI and stdio MCP server entrypoint (zero external dependencies).

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  applySync,
  initRepo,
  planProjections,
  removeRule,
  upsertRule,
} from '../lib/compiler.mjs';
import {
  initGlobal,
  planGlobalProjections,
  removeGlobalRule,
  syncGlobal,
  upsertGlobalRule,
} from '../lib/global.mjs';
import {
  configureHubInheritance,
  explainRules,
  getRulebookStatus,
  initHub,
  listHubCatalog,
  listHubs,
  pullHubRules,
  readHubRule,
  registerHub,
  reorderHubSubscriptions,
  resolveHub,
  searchHubRules,
  storeHubRule,
  subscribeToHub,
  unregisterHub,
  unsubscribeFromHub,
} from '../lib/hub.mjs';
import { auditGlobalRepo, auditRepo } from '../lib/auditor.mjs';
import {
  absorbHarnessChanges,
  adoptScope,
  listBackupSnapshots,
  restoreBackupSnapshot,
} from '../lib/adopt.mjs';
import { bootstrapRulebook } from '../lib/bootstrap.mjs';
import { explainHarnessDiscovery } from '../lib/spi-port.mjs';
import {
  evaluateCommandAgainstPolicies,
  evaluateNetworkAgainstPolicies,
  loadCanonicalPolicies,
  loadEffectivePolicies,
  parseStarlarkPolicy,
  removePolicy,
  upsertPolicy,
} from '../lib/policy.mjs';
import { migrateRepo } from '../lib/migrator.mjs';
import {
  getCrossProviderMatrix,
  listDocs,
  readDoc,
  searchDocs,
} from '../lib/docs.mjs';
import {
  globalRulesDir,
  loadCanonicalRules,
  loadCanonicalRulesFromDir,
  migrateConfig,
  normalizeRuleRelPath,
  resolveRepoRoot,
} from '../lib/config.mjs';
import { serveMcp } from '../lib/mcp.mjs';

const LIB_DIR = fileURLToPath(new URL('../lib', import.meta.url));

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  const multi = new Set(['path', 'harness', 'pack', 'include', 'exclude', 'extends', 'pack-extends', 'required-pack', 'file']);
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    let key;
    let val;
    if (eq !== -1) {
      key = token.slice(2, eq);
      val = token.slice(eq + 1);
    } else {
      key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        val = true;
      } else {
        val = next;
        i += 1;
      }
    }
    if (multi.has(key)) {
      if (!Array.isArray(flags[key])) flags[key] = [];
      flags[key].push(val);
    } else {
      flags[key] = val;
    }
  }
  return { positionals, flags };
}

function splitCsv(val) {
  if (!val) return undefined;
  if (Array.isArray(val)) return val.flatMap((v) => String(v).split(',')).map((s) => s.trim()).filter(Boolean);
  return String(val).split(',').map((s) => s.trim()).filter(Boolean);
}

function printJson(value, ok = true) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  if (!ok) process.exitCode = 1;
}

function usage() {
  process.stdout.write(
    [
      'rulebook — canonical cross-harness rules manager (Claude Code, Codex, Antigravity)',
      '',
      'Usage:',
      '  rulebook mcp',
      '  rulebook status [--repo <dir>]',
      '  rulebook bootstrap [--global | --repo <dir>] [--auto] [--dry-run]',
      '  rulebook adopt [--global | --repo <dir>] [--apply] [--harnesses ...]',
      '  rulebook absorb [--global | --repo <dir>] [--from-event] [--file <path>...] [--dry-run]',
      '  rulebook restore [<backup-id>] [--global | --repo <dir>]',
      '  rulebook policy list|upsert|remove|import|check [--global | --repo <dir>] ...',
      '  rulebook explain [--global | --repo <dir>] [--rule <filter>]',
      '  rulebook config migrate [--global | --repo <dir>] [--apply]',
      '  rulebook init [--global | --repo <dir>] [--harnesses claude,codex,antigravity] [--agents-md-mode generated|managed-section] [--embed-sync] [--dry-run] [--force]',
      '  rulebook sync [--global | --repo <dir>] [--check] [--force]',
      '  rulebook check [--global | --repo <dir>]',
      '  rulebook audit [--global | --repo <dir>]',
      '  rulebook list [--global | --repo <dir>]',
      '  rulebook read <name> [--global | --repo <dir>]',
      '  rulebook upsert <name> --mode <always|glob|on-demand|manual> [--global | --repo <dir>] [--description <text>] [--path <glob>...] [--overrides <hub/path>] [--locked] [--harness <name>...] [--priority <n>] [--body <text> | --body-stdin]',
      '  rulebook remove <name> [--global | --repo <dir>]',
      '  rulebook migrate [--repo <dir>] [--apply] [--remove-legacy] [--harnesses ...]',
      '  rulebook hub init <dir> [--name <name>] [--description <text>] [--remote <url>] [--extends <hub[:packs]>...] [--required-packs <a,b>] [--no-git-init] [--no-commit] [--set-default]',
      '  rulebook hub extend [--hub <name> | --hub-path <dir>] --parent <name> [--remote <url>] [--ref <ref>] [--packs <a,b>] [--remove] [--required-packs <a,b>] [--no-commit]',
      '  rulebook hub register [--name <name>] [--hub-path <dir>] [--remote <url>] [--set-default]',
      '  rulebook hub unregister <name>',
      '  rulebook hub list',
      '  rulebook hub browse [--hub <name>] [--hub-path <dir>] [--fetch]',
      '  rulebook hub read <rule-path> [--hub <name>] [--hub-path <dir>]',
      '  rulebook hub search <query> [--hub <name>] [--hub-path <dir>]',
      '  rulebook hub store [<name>] [--hub <name>] [--from-repo-rule <rel>] [--mode <mode>] [--description <text>] [--path <glob>...] [--overrides <hub/rel>] [--locked] [--pack <pack>] [--pack-extends <p>...] [--link-local] [--no-commit] [--body <text> | --body-stdin]',
      '  rulebook hub subscribe [--global | --repo <dir>] [--hub <name>] [--hub-path <dir>] [--remote <url>] [--packs a,b] [--include <r>...] [--exclude <r>...] [--ref <ref>] [--replace] [--before <h> | --after <h> | --position <n>] [--no-pull]',
      '  rulebook hub unsubscribe <name> [--global | --repo <dir>] [--no-pull] [--force]',
      '  rulebook hub reorder <hub1,hub2,...> [--global | --repo <dir>] [--no-pull]',
      '  rulebook hub sync|check [--global | --repo <dir>] [--check] [--fetch] [--force]',
      '  rulebook docs list|read|search|matrix ...',
      '',
    ].join('\n'),
  );
}

async function handleHubCli(rest) {
  const [sub, ...subRest] = rest;
  const { positionals, flags } = parseFlags(subRest);
  const isGlobal = Boolean(flags.global);
  const repoRoot = flags.repo ? resolveRepoRoot(flags.repo) : resolveRepoRoot(process.cwd());

  if (!sub || sub === 'help' || sub === '--help') {
    usage();
    return;
  }

  if (sub === 'init') {
    const dir = positionals[0] || flags['hub-path'];
    if (!dir) throw new Error('Usage: rulebook hub init <dir> [--name <name>] [--extends <hub>...] [--no-commit]');
    const res = initHub(dir, {
      name: flags.name,
      description: flags.description,
      remote: flags.remote,
      defaultBranch: flags['default-branch'] || 'main',
      extendsHubs: Array.isArray(flags.extends) ? flags.extends : (flags.extends ? [flags.extends] : []),
      requiredPacks: splitCsv(flags['required-packs'] ?? flags['required-pack']) ?? [],
      gitInit: !flags['no-git-init'],
      commit: !flags['no-commit'],
      register: !flags['no-register'],
      setDefault: Boolean(flags['set-default']),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'extend') {
    const resolved = resolveHub({
      repoRoot,
      hubName: flags.hub,
      hubPath: flags['hub-path'] || positionals[0],
    });
    if (!resolved.ok) {
      printJson(resolved, false);
      return;
    }
    const action = flags.remove
      ? 'remove'
      : (!flags.parent && (flags['required-packs'] || flags['required-pack']))
        ? 'set-required-packs'
        : 'add';
    const res = configureHubInheritance(resolved.dir, {
      action,
      parentName: flags.parent || null,
      remote: flags.remote || null,
      parentPath: flags['parent-path'] || null,
      ref: flags.ref || null,
      packs: flags.packs !== undefined || flags.pack !== undefined ? splitCsv(flags.packs ?? flags.pack) : undefined,
      include: flags.include !== undefined ? splitCsv(flags.include) : undefined,
      exclude: flags.exclude !== undefined ? splitCsv(flags.exclude) : undefined,
      requiredPacks: flags['required-packs'] !== undefined || flags['required-pack'] !== undefined
        ? splitCsv(flags['required-packs'] ?? flags['required-pack'])
        : undefined,
      commit: !flags['no-commit'],
      commitMessage: flags['commit-message'] || null,
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'register') {
    const res = registerHub({
      name: flags.name,
      hubPath: flags['hub-path'] || positionals[0],
      remote: flags.remote,
      defaultBranch: flags['default-branch'] || 'main',
      setDefault: Boolean(flags['set-default']),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'unregister') {
    const name = positionals[0] || flags.name;
    if (!name) throw new Error('Usage: rulebook hub unregister <name>');
    const res = unregisterHub(name);
    printJson(res, res.ok);
    return;
  }

  if (sub === 'list') {
    printJson(listHubs(), true);
    return;
  }

  if (sub === 'browse' || sub === 'read' || sub === 'search') {
    const resolved = resolveHub({
      repoRoot,
      hubName: flags.hub,
      hubPath: flags['hub-path'],
      hubRemote: flags.remote,
      fetch: Boolean(flags.fetch),
    });
    if (!resolved.ok) {
      printJson(resolved, false);
      return;
    }
    if (sub === 'browse') {
      const res = listHubCatalog(resolved.dir);
      printJson(res, res.ok);
      return;
    }
    if (sub === 'read') {
      const rulePath = positionals[0];
      if (!rulePath) throw new Error('Usage: rulebook hub read <rule-path>');
      const res = readHubRule(resolved.dir, rulePath);
      printJson(res, res.ok);
      return;
    }
    const query = positionals.join(' ');
    if (!query) throw new Error('Usage: rulebook hub search <query>');
    const res = searchHubRules(resolved.dir, query);
    printJson(res, res.ok);
    return;
  }

  if (sub === 'store') {
    const resolved = resolveHub({
      repoRoot,
      hubName: flags.hub,
      hubPath: flags['hub-path'],
    });
    if (!resolved.ok) {
      printJson(resolved, false);
      return;
    }
    let body = typeof flags.body === 'string' ? flags.body : undefined;
    if (flags['body-stdin']) body = fs.readFileSync(0, 'utf8');
    const res = storeHubRule(resolved.dir, {
      name: positionals[0] || flags.name,
      mode: flags.mode,
      description: flags.description,
      paths: flags.path ? flags.path.map((p) => String(p).trim()).filter(Boolean) : undefined,
      harnesses: splitCsv(flags.harness),
      priority: flags.priority !== undefined ? Number.parseInt(String(flags.priority), 10) : undefined,
      id: flags.id,
      overrides: flags.overrides,
      locked: flags.locked !== undefined ? Boolean(flags.locked) : undefined,
      body,
      pack: Array.isArray(flags.pack) ? flags.pack[0] : flags.pack ?? null,
      packDescription: flags['pack-description'] || '',
      packExtends: flags['pack-extends'] !== undefined ? splitCsv(flags['pack-extends']) : null,
      fromRepoRoot: flags['from-repo-rule'] ? repoRoot : null,
      fromRepoRule: flags['from-repo-rule'] || null,
      linkLocal: Boolean(flags['link-local']),
      commit: !flags['no-commit'],
      commitMessage: flags['commit-message'] || null,
      dryRun: Boolean(flags['dry-run']),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'subscribe') {
    const packs = splitCsv(flags.packs ?? flags.pack) ?? [];
    const include = splitCsv(flags.include) ?? [];
    const exclude = splitCsv(flags.exclude) ?? [];
    const res = subscribeToHub({
      repoRoot: isGlobal ? null : repoRoot,
      scope: isGlobal ? 'global' : 'project',
      hubName: flags.hub,
      hubPath: flags['hub-path'],
      hubRemote: flags.remote,
      ref: flags.ref,
      packs,
      include,
      exclude,
      replace: Boolean(flags.replace),
      before: flags.before || null,
      after: flags.after || null,
      position: flags.position !== undefined ? Number.parseInt(String(flags.position), 10) : null,
      pull: !flags['no-pull'],
      force: Boolean(flags.force),
      fetch: Boolean(flags.fetch),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'unsubscribe') {
    const hubName = positionals[0] || flags.hub;
    if (!hubName) throw new Error('Usage: rulebook hub unsubscribe <hub-name> [--global | --repo <dir>]');
    const res = unsubscribeFromHub({
      repoRoot: isGlobal ? null : repoRoot,
      scope: isGlobal ? 'global' : 'project',
      hubName,
      pull: !flags['no-pull'],
      force: Boolean(flags.force),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'reorder') {
    const order = splitCsv(positionals[0] || flags.order) ?? [];
    if (order.length === 0) throw new Error('Usage: rulebook hub reorder <hub1,hub2,...> [--global | --repo <dir>]');
    const res = reorderHubSubscriptions({
      repoRoot: isGlobal ? null : repoRoot,
      scope: isGlobal ? 'global' : 'project',
      order,
      pull: !flags['no-pull'],
      force: Boolean(flags.force),
    });
    printJson(res, res.ok);
    return;
  }

  if (sub === 'sync' || sub === 'check') {
    const check = sub === 'check' || Boolean(flags.check);
    const res = pullHubRules({
      repoRoot: isGlobal ? null : repoRoot,
      scope: isGlobal ? 'global' : 'project',
      check,
      force: Boolean(flags.force),
      fetch: Boolean(flags.fetch),
    });
    printJson(res, res.ok);
    return;
  }

  throw new Error(`Unknown hub subcommand "${sub}"`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    usage();
    return;
  }

  if (cmd === 'mcp') {
    await serveMcp();
    return;
  }

  if (cmd === 'hub') {
    await handleHubCli(rest);
    return;
  }

  const { positionals, flags } = parseFlags(rest);
  const isGlobal = Boolean(flags.global);
  const repoRoot = flags.repo ? resolveRepoRoot(flags.repo) : resolveRepoRoot(process.cwd());

  if (cmd === 'status') {
    printJson(getRulebookStatus(repoRoot), true);
    return;
  }

  if (cmd === 'explain') {
    const res = explainRules({
      repoRoot: isGlobal ? null : repoRoot,
      scope: isGlobal ? 'global' : 'project',
      ruleFilter: flags.rule || positionals[0] || null,
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'config') {
    const sub = positionals[0];
    if (sub === 'migrate') {
      const res = migrateConfig({
        repoRoot: isGlobal ? null : repoRoot,
        scope: isGlobal ? 'global' : 'project',
        dryRun: !flags.apply,
      });
      printJson(res, res.ok);
      return;
    }
    throw new Error('Usage: rulebook config migrate [--global | --repo <dir>] [--apply]');
  }

  if (cmd === 'init') {
    const res = isGlobal
      ? initGlobal({
          harnesses: splitCsv(flags.harnesses),
          rootFileMode: flags['agents-md-mode'],
          claudeOnDemand: flags['claude-on-demand'],
          claudeManual: flags['claude-manual'],
          codexIndex: flags['no-codex-index'] ? false : undefined,
          force: Boolean(flags.force),
          dryRun: Boolean(flags['dry-run']),
        })
      : initRepo(repoRoot, {
          harnesses: splitCsv(flags.harnesses),
          agentsMdMode: flags['agents-md-mode'],
          claudeOnDemand: flags['claude-on-demand'],
          claudeManual: flags['claude-manual'],
          codexIndex: flags['no-codex-index'] ? false : undefined,
          embedSync: Boolean(flags['embed-sync']),
          force: Boolean(flags.force),
          dryRun: Boolean(flags['dry-run']),
          libDir: LIB_DIR,
        });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'sync' || cmd === 'check') {
    const check = cmd === 'check' || Boolean(flags.check);
    const res = isGlobal
      ? syncGlobal({ check, force: Boolean(flags.force) })
      : applySync(repoRoot, { check, force: Boolean(flags.force) });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'audit') {
    const res = isGlobal ? auditGlobalRepo() : auditRepo(repoRoot);
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'list') {
    if (isGlobal) {
      const plan = planGlobalProjections();
      printJson(
        {
          ok: true,
          scope: 'global',
          globalHome: plan.globalHome,
          initialized: plan.installed,
          config: plan.config.global,
          overrides: plan.overrides,
          rules: plan.rules.map((r) => ({
            relPath: r.relPath,
            sourcePath: r.sourcePath,
            slug: r.slug,
            fromHub: r.fromHub,
            mode: r.frontmatter.mode ?? null,
            description: r.frontmatter.description ?? '',
            paths: r.frontmatter.paths ?? [],
            projections: plan.ruleProjections.get(r.relPath) ?? [],
            bytes: r.bytes,
            lines: r.lines,
          })),
        },
        true,
      );
      return;
    }
    const plan = planProjections(repoRoot);
    printJson(
      {
        ok: true,
        scope: 'project',
        repoRoot,
        initialized: plan.configExists,
        config: plan.config,
        overrides: plan.overrides,
        rules: plan.rules.map((r) => ({
          relPath: r.relPath,
          sourcePath: r.sourcePath,
          slug: r.slug,
          fromHub: r.fromHub,
          mode: r.frontmatter.mode ?? null,
          description: r.frontmatter.description ?? '',
          paths: r.frontmatter.paths ?? [],
          projections: plan.ruleProjections.get(r.relPath) ?? [],
          bytes: r.bytes,
          lines: r.lines,
        })),
      },
      true,
    );
    return;
  }

  if (cmd === 'read') {
    const name = positionals[0];
    if (!name) throw new Error('Usage: rulebook read <name> [--global | --repo <dir>]');
    const relPath = normalizeRuleRelPath(name);
    if (isGlobal) {
      const rulesRoot = globalRulesDir();
      const rule = loadCanonicalRulesFromDir(rulesRoot, rulesRoot).find((r) => r.relPath === relPath);
      if (!rule) throw new Error(`Global rule "${relPath}" not found`);
      const plan = planGlobalProjections();
      const projPaths = plan.ruleProjections.get(relPath) ?? [];
      const previews = {};
      for (const p of projPaths) {
        if (plan.projections.has(p)) previews[p] = plan.projections.get(p).content;
      }
      printJson({ ok: true, scope: 'global', rule: { ...rule, projections: projPaths }, previews }, true);
      return;
    }
    const rule = loadCanonicalRules(repoRoot).find((r) => r.relPath === relPath);
    if (!rule) throw new Error(`Canonical rule ".rules/${relPath}" not found`);
    const plan = planProjections(repoRoot);
    const projPaths = plan.ruleProjections.get(relPath) ?? [];
    const previews = {};
    for (const p of projPaths) {
      if (plan.projections.has(p)) previews[p] = plan.projections.get(p).content;
    }
    printJson({ ok: true, scope: 'project', rule: { ...rule, projections: projPaths }, previews }, true);
    return;
  }

  if (cmd === 'upsert') {
    const name = positionals[0];
    if (!name || !flags.mode) {
      throw new Error('Usage: rulebook upsert <name> --mode <mode> [--body <text> | --body-stdin]');
    }
    let body = typeof flags.body === 'string' ? flags.body : '';
    if (flags['body-stdin']) body = fs.readFileSync(0, 'utf8');
    const payload = {
      name,
      mode: flags.mode,
      description: flags.description,
      paths: flags.path ? flags.path.map((p) => String(p).trim()).filter(Boolean) : undefined,
      harnesses: splitCsv(flags.harness),
      priority: flags.priority !== undefined ? Number.parseInt(String(flags.priority), 10) : undefined,
      id: flags.id,
      overrides: flags.overrides,
      locked: flags.locked !== undefined ? Boolean(flags.locked) : undefined,
      body,
      sync: !flags['no-sync'],
      force: Boolean(flags.force),
    };
    const res = isGlobal ? upsertGlobalRule(payload) : upsertRule(repoRoot, payload);
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'remove') {
    const name = positionals[0];
    if (!name) throw new Error('Usage: rulebook remove <name> [--global | --repo <dir>]');
    const res = isGlobal
      ? removeGlobalRule(name, { sync: !flags['no-sync'] })
      : removeRule(repoRoot, name, { sync: !flags['no-sync'] });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'bootstrap') {
    const scope = isGlobal ? 'global' : flags.repo ? 'project' : 'both';
    const res = bootstrapRulebook({
      scope,
      repoRoot: scope === 'global' ? null : repoRoot,
      auto: Boolean(flags.auto),
      embedSync: !flags['no-embed-sync'],
      dryRun: Boolean(flags['dry-run']),
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'adopt') {
    const res = adoptScope({
      scope: isGlobal ? 'global' : 'project',
      repoRoot: isGlobal ? null : repoRoot,
      harnesses: splitCsv(flags.harnesses) ?? null,
      embedSync: !flags['no-embed-sync'],
      dryRun: !flags.apply,
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'absorb') {
    const isSpiEvent = Boolean(flags['from-spi-event'] || flags['from-event']);
    let spiEvent = null;
    if (isSpiEvent && !process.stdin.isTTY) {
      try {
        const rawIn = fs.readFileSync(0, 'utf8').trim();
        if (rawIn) spiEvent = JSON.parse(rawIn);
      } catch {
        // ignore non-json stdin
      }
    }
    const res = absorbHarnessChanges({
      scope: isGlobal ? 'global' : 'project',
      repoRoot: isGlobal ? null : repoRoot,
      targetFiles: Array.isArray(flags.file) ? flags.file : null,
      fromEvent: isSpiEvent,
      spiEvent,
      dryRun: Boolean(flags['dry-run']),
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'providers') {
    const res = explainHarnessDiscovery({ workspaceRoot: isGlobal ? null : repoRoot });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'restore') {
    const id = positionals[0] || flags['backup-id'];
    if (!id) {
      printJson(
        { ok: true, scope: isGlobal ? 'global' : 'project', backups: listBackupSnapshots({ scope: isGlobal ? 'global' : 'project', repoRoot: isGlobal ? null : repoRoot }) },
        true,
      );
      return;
    }
    const res = restoreBackupSnapshot(id, { scope: isGlobal ? 'global' : 'project', repoRoot: isGlobal ? null : repoRoot });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'policy') {
    const sub = positionals[0] || 'list';
    const scope = isGlobal ? 'global' : 'project';
    const targetRepo = isGlobal ? null : repoRoot;
    if (sub === 'list') {
      const res = loadCanonicalPolicies({ scope, repoRoot: targetRepo });
      printJson(res, res.ok);
      return;
    }
    if (sub === 'check') {
      const loaded = loadEffectivePolicies({ repoRoot: targetRepo });
      if (flags.url) {
        printJson({ ok: true, kind: 'network', ...evaluateNetworkAgainstPolicies(flags.url, loaded.policies) }, true);
        return;
      }
      const cmdStr = flags.command || positionals.slice(1).join(' ');
      if (!cmdStr) throw new Error('Usage: rulebook policy check -- <command> | --url <url>');
      printJson({ ok: true, kind: 'command', ...evaluateCommandAgainstPolicies(cmdStr, loaded.policies) }, true);
      return;
    }
    if (sub === 'remove') {
      const id = positionals[1] || flags.id;
      if (!id) throw new Error('Usage: rulebook policy remove <id> [--global | --repo <dir>]');
      const res = removePolicy(id, { scope, repoRoot: targetRepo });
      if (res.ok && !flags['no-sync']) res.sync = isGlobal ? syncGlobal() : applySync(targetRepo);
      printJson(res, res.ok);
      return;
    }
    if (sub === 'import') {
      const file = positionals[1] || (Array.isArray(flags.file) ? flags.file[0] : flags.file);
      if (!file) throw new Error('Usage: rulebook policy import <file.rules> [--id <id>] [--global | --repo <dir>]');
      const raw = fs.readFileSync(file, 'utf8');
      const id = flags.id || file.split('/').pop().replace(/\.rules$/i, '');
      const parsed = parseStarlarkPolicy(raw, file);
      if (!parsed.ok || parsed.rules.length === 0) {
        printJson({ ok: false, errors: parsed.errors.length > 0 ? parsed.errors : ['No valid Starlark rules found'] }, false);
        return;
      }
      const res = upsertPolicy({ scope, repoRoot: targetRepo, id, description: flags.description || `Imported from ${file}`, rules: parsed.rules });
      if (res.ok && !flags['no-sync']) res.sync = isGlobal ? syncGlobal() : applySync(targetRepo);
      printJson(res, res.ok);
      return;
    }
    if (sub === 'upsert') {
      const file = positionals[1] || (Array.isArray(flags.file) ? flags.file[0] : flags.file);
      if (!file) throw new Error('Usage: rulebook policy upsert <policy.json> [--global | --repo <dir>]');
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const res = upsertPolicy({ scope, repoRoot: targetRepo, ...parsed });
      if (res.ok && !flags['no-sync']) res.sync = isGlobal ? syncGlobal() : applySync(targetRepo);
      printJson(res, res.ok);
      return;
    }
    throw new Error('Usage: rulebook policy <list|upsert|remove|import|check>');
  }

  if (cmd === 'migrate') {
    const res = migrateRepo(repoRoot, {
      dryRun: !flags.apply,
      harnesses: splitCsv(flags.harnesses),
      removeLegacy: Boolean(flags['remove-legacy']),
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'docs') {
    const sub = positionals[0];
    if (sub === 'list') {
      printJson({ ok: true, docs: listDocs({ provider: flags.provider }) }, true);
      return;
    }
    if (sub === 'read') {
      const doc = readDoc({ uri: flags.uri, provider: flags.provider, topic: flags.topic });
      if (!doc) throw new Error('Reference document not found');
      printJson({ ok: true, doc }, true);
      return;
    }
    if (sub === 'search') {
      const query = positionals.slice(1).join(' ');
      if (!query) throw new Error('Usage: rulebook docs search <query> [--provider <p>]');
      const limit = flags.limit ? Number.parseInt(String(flags.limit), 10) : 6;
      printJson({ ok: true, query, results: searchDocs(query, { provider: flags.provider, limit }) }, true);
      return;
    }
    if (sub === 'matrix') {
      const topic = positionals[1] || 'all';
      const result = getCrossProviderMatrix(topic);
      if (!result) throw new Error(`Unknown matrix topic "${topic}"`);
      printJson({ ok: true, ...result }, true);
      return;
    }
    throw new Error('Usage: rulebook docs <list|read|search|matrix>');
  }

  throw new Error(`Unknown command "${cmd}". Run "rulebook --help" for usage.`);
}

main().catch((err) => {
  printJson({ ok: false, error: err.message }, false);
});
