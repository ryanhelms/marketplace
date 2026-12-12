// Rulebook Network Graph Aggregator & Zero-Dependency Local Browser Dashboard Server.
// Powers both the SEP-1865 MCP App (`ui://rulebook/dashboard.html` via `rulebook_open_dashboard`)
// and the standalone browser view (`node scripts/rulebook.mjs dashboard`).

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { planProjections, applySync } from './compiler.mjs';
import {
  globalConfigPath,
  globalRulesDir,
  loadCanonicalRules,
  loadCanonicalRulesFromDir,
  loadConfig,
  loadGlobalConfig,
  resolveGlobalHome,
  resolveRepoRoot,
} from './config.mjs';
import { syncGlobal } from './global.mjs';
import {
  explainRules,
  listHubCatalog,
  listHubs,
  parseHubLocator,
  pullHubRules,
  readHubRule,
} from './hub.mjs';
import { applyOptimizations, optimizeAll } from './optimizer.mjs';
import { loadCanonicalPolicies } from './policy.mjs';
import { loadMachineRegistry } from './registry.mjs';
import { detectActiveHarnesses } from './spi-port.mjs';
import { computeSnapshotRevision, createRulebookWatchBus } from './watcher.mjs';

const PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const RULEBOOK_DASHBOARD_URI = 'ui://rulebook/dashboard.html';
export const MCP_APP_MIME = 'text/html;profile=mcp-app';

const HARNESS_LABELS = Object.freeze({
  claude: 'Claude Code',
  codex: 'OpenAI Codex',
  antigravity: 'Google Antigravity',
  copilot: 'GitHub Copilot',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
});

/**
 * Load the compiled single-file SEP-1865 / browser HTML bundle (`assets/dashboard.html`).
 * Honors `RULEBOOK_DASHBOARD_HTML` override for zero-rebuild UI hot reload.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function loadDashboardHtml(env = process.env) {
  const customPath = env?.RULEBOOK_DASHBOARD_HTML ? path.resolve(env.RULEBOOK_DASHBOARD_HTML) : null;
  const target = customPath && fs.existsSync(customPath)
    ? customPath
    : path.join(PLUGIN_ROOT, 'assets', 'dashboard.html');
  return fs.readFileSync(target, 'utf8');
}

function inferOrgFromRemote(remote, localPath = null) {
  if (remote) {
    const loc = parseHubLocator(remote);
    if (loc?.owner) return loc.owner;
    if (loc?.namespace) return loc.namespace.split('/')[0] || 'gitlab';
  }
  if (localPath) {
    const parts = path.resolve(localPath).split(path.sep).filter(Boolean);
    const ghIdx = parts.lastIndexOf('GitHub');
    if (ghIdx !== -1 && parts[ghIdx + 1] && parts[ghIdx + 2]) {
      return parts[ghIdx + 1];
    }
  }
  return 'local';
}

function discoverRulebookWorkspaces({ defaultCwd = process.cwd(), scanDirs = [], env = process.env } = {}) {
  /** @type {Set<string>} */
  const found = new Set();

  const tryAdd = (candidate) => {
    if (!candidate) return;
    try {
      const abs = fs.existsSync(candidate) ? fs.realpathSync(candidate) : path.resolve(candidate);
      if (fs.existsSync(path.join(abs, '.rules', 'config.json'))) {
        found.add(abs);
      }
    } catch {
      // ignore unreadable paths
    }
  };

  const activeRepo = resolveRepoRoot(defaultCwd);
  if (activeRepo) tryAdd(activeRepo);

  const reg = loadMachineRegistry(env, { pruneMissing: true });
  for (const ws of Object.values(reg.workspaces || {})) {
    if (ws?.repoRoot) tryAdd(ws.repoRoot);
  }

  for (const dir of scanDirs || []) {
    tryAdd(dir);
  }

  // On the real user home (when RULEBOOK_HOME isn't sandboxed to /tmp), do a fast O(1)-depth check of ~/GitHub/{*,*/*}
  if (!env.RULEBOOK_HOME) {
    const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
    const ghRoot = path.join(home, 'GitHub');
    if (fs.existsSync(ghRoot)) {
      try {
        for (const l1 of fs.readdirSync(ghRoot, { withFileTypes: true })) {
          if (!l1.isDirectory() || l1.name.startsWith('.')) continue;
          const p1 = path.join(ghRoot, l1.name);
          tryAdd(p1);
          try {
            for (const l2 of fs.readdirSync(p1, { withFileTypes: true })) {
              if (!l2.isDirectory() || l2.name.startsWith('.')) continue;
              tryAdd(path.join(p1, l2.name));
            }
          } catch {
            // ignore permission errors
          }
        }
      } catch {
        // ignore
      }
    }
  }

  return [...found].sort((a, b) => a.localeCompare(b));
}

/**
 * Build the complete live Rulebook Network Graph & Dashboard payload across hubs, packs,
 * canonical rules, executable policies, global & project workspaces, and harness projections.
 *
 * @param {{
 *   defaultCwd?: string,
 *   initialTab?: 'network' | 'hubs' | 'rules' | 'workspaces',
 *   focusHub?: string | null,
 *   initialSearch?: string,
 *   scanDirs?: string[],
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 */
export function buildRulebookDashboardSnapshot({
  defaultCwd = process.cwd(),
  initialTab = 'network',
  focusHub = null,
  initialSearch = '',
  scanDirs = [],
  env = process.env,
} = {}) {
  const generatedAt = new Date().toISOString();
  const activeRepo = resolveRepoRoot(defaultCwd);
  const globalLoaded = loadGlobalConfig(env);
  const hubsListed = listHubs(env);
  const workspacePaths = discoverRulebookWorkspaces({ defaultCwd, scanDirs, env });

  /** @type {Array<Object>} */
  const nodes = [];
  /** @type {Array<Object>} */
  const edges = [];
  const edgeKeys = new Set();

  const addEdge = (from, to, kind, label = '', meta = {}) => {
    const key = `${from}::${to}::${kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ id: key, from, to, kind, label, ...meta });
  };

  // 1. Collect all known hubs (registered + referenced in global/project subscriptions)
  /** @type {Map<string, { name: string, path: string | null, remote: string | null, transport: string, isDefault: boolean, commit: string | null }>} */
  const hubSpecs = new Map();
  for (const h of hubsListed.hubs || []) {
    hubSpecs.set(h.name, {
      name: h.name,
      path: h.path || null,
      remote: h.remote || null,
      transport: h.transport || 'local',
      isDefault: Boolean(h.isDefault),
      commit: h.commit || null,
    });
  }
  for (const sub of globalLoaded.config.global?.hubs || []) {
    if (sub?.name && !hubSpecs.has(sub.name)) {
      hubSpecs.set(sub.name, {
        name: sub.name,
        path: sub.path || null,
        remote: sub.remote || null,
        transport: sub.transport || 'github',
        isDefault: false,
        commit: null,
      });
    }
  }

  /** @type {Array<Object>} */
  const hubsCatalog = [];
  /** @type {Array<Object>} */
  const allRules = [];
  /** @type {Array<Object>} */
  const allPolicies = [];
  /** @type {Map<string, string>} */
  const ruleNodeByHubRel = new Map();

  for (const spec of [...hubSpecs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const target = spec.path && fs.existsSync(spec.path) ? spec.path : spec.remote;
    let cat = null;
    if (target) {
      try {
        cat = listHubCatalog(target, { includeInherited: true, fetch: false, env });
      } catch (err) {
        cat = { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    const org = inferOrgFromRemote(spec.remote, spec.path);
    const hubNodeId = `hub:${spec.name}`;
    const rulesInHub = [];
    const policiesInHub = [];
    const packsInHub = [];

    if (cat?.ok) {
      for (const r of cat.rules || []) {
        let body = '';
        let frontmatter = {};
        if (target) {
          try {
            const full = readHubRule(target, r.relPath, { env });
            if (full.ok) {
              body = full.body;
              frontmatter = full.frontmatter || {};
            }
          } catch {
            // keep metadata-only
          }
        }
        const ruleId = `rule:${spec.name}:${r.relPath}`;
        ruleNodeByHubRel.set(`${spec.name}/${r.relPath}`, ruleId);
        const ruleItem = {
          id: ruleId,
          originKind: 'hub',
          originName: spec.name,
          org,
          relPath: r.relPath,
          sourceUri: spec.path ? path.join(spec.path, 'rules', r.relPath) : `${spec.remote || spec.name}#rules/${r.relPath}`,
          mode: r.mode || 'always',
          locked: Boolean(r.locked),
          overrides: r.overrides || null,
          paths: r.paths || [],
          harnesses: Array.isArray(frontmatter.harnesses) ? frontmatter.harnesses : null,
          priority: r.priority ?? 50,
          description: r.description || '',
          bytes: r.bytes || 0,
          lines: r.lines || 0,
          estimatedTokens: Math.ceil((r.bytes || 0) / 4),
          body,
          frontmatter,
        };
        rulesInHub.push(ruleItem);
        allRules.push(ruleItem);

        nodes.push({
          id: ruleId,
          kind: 'rule',
          layer: 2,
          label: r.relPath,
          sublabel: `${spec.name} · ${r.mode || 'always'}${r.locked ? ' · locked' : ''}`,
          org,
          hubName: spec.name,
          mode: ruleItem.mode,
          locked: ruleItem.locked,
          overrides: ruleItem.overrides,
          bytes: ruleItem.bytes,
          estimatedTokens: ruleItem.estimatedTokens,
          data: ruleItem,
        });
      }

      for (const pol of cat.policies || []) {
        let rawDoc = null;
        if (spec.path && fs.existsSync(path.join(spec.path, 'policies', pol.relPath))) {
          try {
            rawDoc = JSON.parse(fs.readFileSync(path.join(spec.path, 'policies', pol.relPath), 'utf8'));
          } catch {
            rawDoc = null;
          }
        }
        const polNodeId = `policy:${spec.name}:${pol.id}`;
        const polItem = {
          id: polNodeId,
          policyId: pol.id,
          originKind: 'hub',
          originName: spec.name,
          org,
          relPath: `policies/${pol.relPath}`,
          sourceUri: spec.path ? path.join(spec.path, 'policies', pol.relPath) : `${spec.remote || spec.name}#policies/${pol.relPath}`,
          description: pol.description || '',
          locked: Boolean(pol.locked),
          ruleCount: pol.ruleCount || 0,
          bytes: pol.bytes || 0,
          rules: rawDoc?.rules || [],
        };
        policiesInHub.push(polItem);
        allPolicies.push(polItem);

        nodes.push({
          id: polNodeId,
          kind: 'policy',
          layer: 2,
          label: `${pol.id}.json`,
          sublabel: `${spec.name} · ${polItem.ruleCount} guard(s)`,
          org,
          hubName: spec.name,
          locked: polItem.locked,
          data: polItem,
        });
      }

      for (const p of cat.packs || []) {
        const packNodeId = `pack:${spec.name}:${p.name}`;
        const packItem = {
          id: packNodeId,
          hubName: spec.name,
          name: p.name,
          description: p.description || '',
          required: Boolean(p.required),
          isDefault: (cat.manifest?.defaultPacks || []).includes(p.name),
          extends: p.extends || [],
          directRules: p.directRules || [],
          resolvedRules: p.resolvedRules || [],
          directPolicies: p.directPolicies || [],
          resolvedPolicies: p.resolvedPolicies || [],
        };
        packsInHub.push(packItem);

        nodes.push({
          id: packNodeId,
          kind: 'pack',
          layer: 1,
          label: `${spec.name}:${p.name}`,
          sublabel: `${(p.resolvedRules || []).length} rules${(p.resolvedPolicies || []).length ? ` · ${p.resolvedPolicies.length} pol` : ''}`,
          org,
          hubName: spec.name,
          packName: p.name,
          required: packItem.required,
          data: packItem,
        });

        addEdge(hubNodeId, packNodeId, 'contains-pack');

        for (const rRel of p.directRules || []) {
          const rId = `rule:${spec.name}:${rRel}`;
          addEdge(packNodeId, rId, 'pack-rule');
        }
        for (const polRel of p.directPolicies || []) {
          const cleanId = polRel.replace(/\.json$/i, '');
          addEdge(packNodeId, `policy:${spec.name}:${cleanId}`, 'pack-policy');
        }
      }
    }

    const hubRecord = {
      id: hubNodeId,
      name: spec.name,
      org,
      isDefault: spec.isDefault,
      path: spec.path,
      remote: spec.remote,
      transport: cat?.transport || spec.transport,
      existsLocally: Boolean(spec.path && fs.existsSync(spec.path)),
      commit: cat?.commit ? String(cat.commit).slice(0, 12) : spec.commit,
      ok: Boolean(cat?.ok),
      error: cat && !cat.ok ? cat.error : null,
      description: cat?.manifest?.description || '',
      defaultPacks: cat?.manifest?.defaultPacks || ['base'],
      requiredPacks: cat?.requiredPacks || [],
      extends: cat?.extends || [],
      packCount: packsInHub.length,
      ruleCount: rulesInHub.length,
      policyCount: policiesInHub.length,
      packs: packsInHub,
      rules: rulesInHub,
      policies: policiesInHub,
    };
    hubsCatalog.push(hubRecord);

    nodes.push({
      id: hubNodeId,
      kind: 'hub',
      layer: 0,
      label: spec.name,
      sublabel: `${org} · ${packsInHub.length} packs · ${rulesInHub.length} rules`,
      org,
      transport: hubRecord.transport,
      isDefault: spec.isDefault,
      data: hubRecord,
    });
  }

  // Second pass over hubs/packs/rules to wire cross-hub `extends`, `pack-extends`, and `overrides` edges
  for (const h of hubsCatalog) {
    for (const ext of h.extends || []) {
      if (ext?.name) {
        addEdge(`hub:${ext.name}`, h.id, 'hub-extends', ext.packs?.length ? ext.packs.join(',') : 'extends');
      }
    }
    for (const p of h.packs || []) {
      for (const parentRef of p.extends || []) {
        const colon = parentRef.indexOf(':');
        const targetPackNode =
          colon > 0
            ? `pack:${parentRef.slice(0, colon)}:${parentRef.slice(colon + 1)}`
            : `pack:${h.name}:${parentRef}`;
        addEdge(targetPackNode, p.id, 'pack-extends');
      }
    }
    for (const r of h.rules || []) {
      if (r.overrides) {
        const cleanOv = String(r.overrides).replace(/^hub\//, '');
        const targetRuleId = ruleNodeByHubRel.get(cleanOv);
        if (targetRuleId) {
          addEdge(r.id, targetRuleId, 'overrides', 'overrides');
        }
      }
    }
  }

  // 2. Global Scope & Discovered Project Workspaces
  /** @type {Array<Object>} */
  const workspaces = [];
  /** @type {Set<string>} */
  const activeHarnessesUnion = new Set();

  // 2a. Global Scope
  if (globalLoaded.config.global?.installed) {
    const gExplain = explainRules({ scope: 'global', env });
    const detected = detectActiveHarnesses({ scope: 'global', env });
    const gHarnesses =
      globalLoaded.config.global.harnesses === 'auto'
        ? detected.harnesses
        : globalLoaded.config.global.harnesses || ['claude', 'codex', 'antigravity'];
    for (const h of gHarnesses) activeHarnessesUnion.add(h);

    const gLocalRules = loadCanonicalRulesFromDir(globalRulesDir(env), globalRulesDir(env)).filter((r) => !r.fromHub);
    for (const lr of gLocalRules) {
      const ruleId = `rule:global:${lr.relPath}`;
      const item = {
        id: ruleId,
        originKind: 'global-local',
        originName: 'global (~/.config/rulebook)',
        org: 'personal',
        relPath: lr.relPath,
        sourceUri: lr.absPath,
        mode: lr.frontmatter.mode || 'always',
        locked: lr.locked,
        overrides: lr.frontmatter.overrides || null,
        paths: lr.frontmatter.paths || [],
        harnesses: lr.frontmatter.harnesses || null,
        priority: lr.frontmatter.priority ?? 50,
        description: lr.frontmatter.description || '',
        bytes: lr.bytes,
        lines: lr.lines,
        estimatedTokens: Math.ceil(lr.bytes / 4),
        body: lr.body,
        frontmatter: lr.frontmatter,
      };
      allRules.push(item);
      nodes.push({
        id: ruleId,
        kind: 'rule',
        layer: 2,
        label: lr.relPath,
        sublabel: 'global local',
        org: 'personal',
        mode: item.mode,
        locked: item.locked,
        bytes: item.bytes,
        estimatedTokens: item.estimatedTokens,
        data: item,
      });
      addEdge(ruleId, 'scope:global', 'local-rule');
    }

    const gPolicies = (loadCanonicalPolicies({ scope: 'global', env }).policies || []).filter((p) => !p.fromHub);
    for (const gp of gPolicies) {
      const polId = `policy:global:${gp.id}`;
      const item = {
        id: polId,
        policyId: gp.id,
        originKind: 'global-local',
        originName: 'global (~/.config/rulebook)',
        org: 'personal',
        relPath: `policies/${gp.id}.json`,
        sourceUri: gp.absPath,
        description: gp.description || '',
        locked: Boolean(gp.locked),
        ruleCount: gp.rules.length,
        bytes: gp.bytes || 0,
        rules: gp.rules,
      };
      allPolicies.push(item);
      nodes.push({
        id: polId,
        kind: 'policy',
        layer: 2,
        label: `${gp.id}.json`,
        sublabel: `global · ${gp.rules.length} guard(s)`,
        org: 'personal',
        locked: item.locked,
        data: item,
      });
      addEdge(polId, 'scope:global', 'local-policy');
    }

    const gSubs = globalLoaded.config.global.hubs || [];
    for (const sub of gSubs) {
      if (!sub || sub.enabled === false || !sub.name) continue;
      if ((sub.packs || []).length > 0) {
        for (const pName of sub.packs) {
          addEdge(`pack:${sub.name}:${pName}`, 'scope:global', 'subscribes', pName);
        }
      } else {
        addEdge(`hub:${sub.name}`, 'scope:global', 'subscribes', (sub.include || []).length ? `${sub.include.length} includes` : 'default');
      }
    }
    for (const h of gHarnesses) {
      addEdge('scope:global', `harness:${h}`, 'projects-to');
    }

    const gWs = {
      id: 'scope:global',
      scope: 'global',
      name: 'Global (~/.config/rulebook)',
      org: 'personal',
      path: resolveGlobalHome(env),
      configPath: globalConfigPath(env),
      isActiveWorkspace: false,
      harnesses: gHarnesses,
      subscriptions: gSubs,
      effectiveRuleCount: gExplain.effectiveRuleCount ?? 0,
      localRuleCount: gLocalRules.length,
      localPolicyCount: gPolicies.length,
      agentsMdBytes: gExplain.budgetSummary?.agentsMdBytes ?? 0,
      agentsMdEstimatedTokens: gExplain.budgetSummary?.agentsMdEstimatedTokens ?? 0,
      maxBytesCap: gExplain.budgetSummary?.caps?.antigravityPerFileBytes ?? 24000,
    };
    workspaces.push(gWs);
    nodes.push({
      id: 'scope:global',
      kind: 'scope',
      layer: 3,
      label: 'Global (~/.config/rulebook)',
      sublabel: `${gWs.effectiveRuleCount} active rules · ${gHarnesses.length} harnesses`,
      org: 'personal',
      isGlobal: true,
      data: gWs,
    });
  }

  // 2b. Project Workspaces
  for (const repoPath of workspacePaths) {
    const cfgLoaded = loadConfig(repoPath);
    if (!cfgLoaded.exists) continue;
    const repoName = path.basename(repoPath);
    const org = inferOrgFromRemote(null, repoPath);
    const wsId = `scope:${repoPath}`;
    const isActive = Boolean(activeRepo && path.resolve(activeRepo) === path.resolve(repoPath));
    const harnesses = cfgLoaded.config.harnesses || ['claude', 'codex', 'antigravity'];
    for (const h of harnesses) activeHarnessesUnion.add(h);

    const canonical = loadCanonicalRules(repoPath);
    const localRules = canonical.filter((r) => !r.fromHub);
    const localPolicies = (loadCanonicalPolicies({ scope: 'project', repoRoot: repoPath, env }).policies || []).filter(
      (p) => !p.fromHub,
    );

    // Only emit individual local rule/policy graph nodes for the active workspace (or repos with <= 3 local rules)
    // so large fleets stay visually clean while still listing full counts in the workspace inspector
    if (isActive || workspacePaths.length <= 4) {
      for (const lr of localRules) {
        const rId = `rule:${repoName}:${lr.relPath}`;
        const item = {
          id: rId,
          originKind: 'project-local',
          originName: repoName,
          org,
          relPath: lr.relPath,
          sourceUri: lr.absPath,
          mode: lr.frontmatter.mode || 'always',
          locked: lr.locked,
          overrides: lr.frontmatter.overrides || null,
          paths: lr.frontmatter.paths || [],
          harnesses: lr.frontmatter.harnesses || null,
          priority: lr.frontmatter.priority ?? 50,
          description: lr.frontmatter.description || '',
          bytes: lr.bytes,
          lines: lr.lines,
          estimatedTokens: Math.ceil(lr.bytes / 4),
          body: lr.body,
          frontmatter: lr.frontmatter,
        };
        allRules.push(item);
        nodes.push({
          id: rId,
          kind: 'rule',
          layer: 2,
          label: lr.relPath,
          sublabel: `${repoName} local`,
          org,
          mode: item.mode,
          locked: item.locked,
          bytes: item.bytes,
          estimatedTokens: item.estimatedTokens,
          data: item,
        });
        addEdge(rId, wsId, 'local-rule');
      }

      for (const lp of localPolicies) {
        const pId = `policy:${repoName}:${lp.id}`;
        const item = {
          id: pId,
          policyId: lp.id,
          originKind: 'project-local',
          originName: repoName,
          org,
          relPath: `.rules/policies/${lp.id}.json`,
          sourceUri: lp.absPath,
          description: lp.description || '',
          locked: Boolean(lp.locked),
          ruleCount: lp.rules.length,
          bytes: lp.bytes || 0,
          rules: lp.rules,
        };
        allPolicies.push(item);
        nodes.push({
          id: pId,
          kind: 'policy',
          layer: 2,
          label: `${lp.id}.json`,
          sublabel: `${repoName} · ${lp.rules.length} guard(s)`,
          org,
          locked: item.locked,
          data: item,
        });
        addEdge(pId, wsId, 'local-policy');
      }
    }

    let plan = null;
    try {
      plan = planProjections(repoPath);
    } catch {
      plan = null;
    }

    const subs = cfgLoaded.config.hubs || [];
    for (const sub of subs) {
      if (!sub || sub.enabled === false || !sub.name) continue;
      if ((sub.packs || []).length > 0) {
        for (const pName of sub.packs) {
          const packId = `pack:${sub.name}:${pName}`;
          const hasPackNode = nodes.some((n) => n.id === packId);
          addEdge(hasPackNode ? packId : `hub:${sub.name}`, wsId, 'subscribes', pName);
        }
      } else {
        addEdge(`hub:${sub.name}`, wsId, 'subscribes', (sub.include || []).length ? `${sub.include.length} includes` : 'default');
      }
    }

    for (const h of harnesses) {
      addEdge(wsId, `harness:${h}`, 'projects-to');
    }

    const wsRecord = {
      id: wsId,
      scope: 'project',
      name: repoName,
      org,
      path: repoPath,
      configPath: path.join(repoPath, '.rules', 'config.json'),
      isActiveWorkspace: isActive,
      harnesses,
      subscriptions: subs,
      effectiveRuleCount: plan?.validRules?.length ?? canonical.length,
      localRuleCount: localRules.length,
      localPolicyCount: localPolicies.length,
      agentsMdBytes: plan?.metrics?.agentsMdBytes ?? 0,
      agentsMdEstimatedTokens: Math.ceil((plan?.metrics?.agentsMdBytes ?? 0) / 4),
      maxBytesCap: cfgLoaded.config.budgets?.agentsMdMaxBytes ?? 24000,
    };
    workspaces.push(wsRecord);
    nodes.push({
      id: wsId,
      kind: 'scope',
      layer: 3,
      label: repoName,
      sublabel: `${org} · ${wsRecord.effectiveRuleCount} rules${isActive ? ' · active' : ''}`,
      org,
      isActiveWorkspace: isActive,
      data: wsRecord,
    });
  }

  // 3. Harness Target Nodes (layer 4)
  for (const hId of [...activeHarnessesUnion].sort()) {
    const scopeSubscribers = edges.filter((e) => e.to === `harness:${hId}` && e.kind === 'projects-to').length;
    nodes.push({
      id: `harness:${hId}`,
      kind: 'harness',
      layer: 4,
      label: HARNESS_LABELS[hId] || hId,
      sublabel: `${scopeSubscribers} scope(s) projected`,
      harnessId: hId,
      data: {
        harnessId: hId,
        label: HARNESS_LABELS[hId] || hId,
        projectedScopeCount: scopeSubscribers,
      },
    });
  }

  // 4. Live Optimization Scorecard
  let optimization = null;
  try {
    const opt = optimizeAll({ cwd: defaultCwd, env });
    optimization = {
      overallScore: opt.scorecard?.overallScore ?? 100,
      grade: opt.scorecard?.grade ?? 'A',
      domains: opt.scorecard?.domains ?? { rules: 100, storage: 100, hubs: 100, policies: 100 },
      totalActions: opt.summary?.totalActions ?? 0,
      quickWinCount: opt.summary?.quickWinCount ?? 0,
      recommendedNextStep: opt.wizard?.recommendedNextStep ?? '',
    };
  } catch {
    optimization = {
      overallScore: 100,
      grade: 'A',
      domains: { rules: 100, storage: 100, hubs: 100, policies: 100 },
      totalActions: 0,
      quickWinCount: 0,
      recommendedNextStep: '',
    };
  }

  const baseSnapshot = {
    ok: true,
    generatedAt,
    initialView: {
      tab: initialTab,
      focusHub,
      search: initialSearch,
    },
    metrics: {
      hubCount: hubsCatalog.length,
      packCount: hubsCatalog.reduce((acc, h) => acc + h.packCount, 0),
      ruleCount: allRules.length,
      lockedRuleCount: allRules.filter((r) => r.locked).length,
      policyCount: allPolicies.length,
      workspaceCount: workspaces.length,
      harnessCount: activeHarnessesUnion.size,
      overallScore: optimization.overallScore,
      grade: optimization.grade,
    },
    optimization,
    hubs: hubsCatalog,
    rules: allRules,
    policies: allPolicies,
    workspaces,
    graph: {
      nodes,
      edges,
    },
  };
  return {
    ...baseSnapshot,
    revision: computeSnapshotRevision(baseSnapshot),
  };
}

/**
 * Format a compact text summary for the LLM context alongside `structuredContent`.
 *
 * @param {ReturnType<typeof buildRulebookDashboardSnapshot>} snap
 * @param {{ dashboardUrl?: string | null }} [extra]
 * @returns {string}
 */
export function formatDashboardSummaryText(snap, { dashboardUrl = null } = {}) {
  const m = snap.metrics;
  const hubLines = snap.hubs
    .map(
      (h) =>
        `- ${h.name} (${h.org}, ${h.transport}): ${h.packCount} pack(s), ${h.ruleCount} rule(s), ${h.policyCount} policy(ies)${h.extends.length ? ` [extends: ${h.extends.map((e) => e.name).join(', ')}]` : ''}`,
    )
    .join('\n');
  return [
    `Rulebook Network Dashboard opened (${m.hubCount} hubs, ${m.packCount} packs, ${m.ruleCount} rules, ${m.policyCount} policies, ${m.workspaceCount} scopes, ${m.harnessCount} harnesses — Optimization: ${m.overallScore}/100 Grade ${m.grade}).`,
    ...(dashboardUrl ? [`Local Browser URL: ${dashboardUrl}`] : []),
    '',
    'Hubs:',
    hubLines || '- (no hubs registered)',
  ].join('\n');
}

function tryOpenSystemBrowser(url) {
  const platform = process.platform;
  const cmd = platform === 'darwin' ? 'open' : platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {});
}

/** @type {Map<string, { bus: ReturnType<typeof createRulebookWatchBus>, activeWaiters: number, idleTimer: ReturnType<typeof setTimeout> | null }>} */
const MCP_WATCH_BUS_POOL = new Map();

/**
 * Wait for a live Rulebook filesystem mutation inside an MCP session (powers the SEP-1865 MCP App
 * live-update loop without needing external `connectDomains` or polling disk).
 *
 * @param {{
 *   defaultCwd?: string,
 *   sinceRevision?: string | null,
 *   timeoutMs?: number,
 *   debounceMs?: number,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 */
export async function watchRulebookDashboardChanges({
  defaultCwd = process.cwd(),
  sinceRevision = null,
  timeoutMs = 25000,
  debounceMs = 150,
  env = process.env,
} = {}) {
  const poolKey = `${path.resolve(defaultCwd)}::${resolveGlobalHome(env)}`;
  let entry = MCP_WATCH_BUS_POOL.get(poolKey);
  if (!entry) {
    const bus = createRulebookWatchBus({
      buildSnapshot: () => buildRulebookDashboardSnapshot({ defaultCwd, env }),
      defaultCwd,
      debounceMs,
      env,
    });
    entry = { bus, activeWaiters: 0, idleTimer: null };
    MCP_WATCH_BUS_POOL.set(poolKey, entry);
  }
  if (entry.idleTimer !== null) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }
  entry.activeWaiters += 1;
  try {
    return await entry.bus.waitForChange({ sinceRevision, timeoutMs });
  } finally {
    entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
    if (entry.activeWaiters === 0) {
      const idleMs = Math.min(15000, Math.max(400, Number(timeoutMs) || 15000));
      const timer = setTimeout(() => {
        const cur = MCP_WATCH_BUS_POOL.get(poolKey);
        if (cur && cur.activeWaiters === 0) {
          cur.bus.close();
          MCP_WATCH_BUS_POOL.delete(poolKey);
        }
      }, idleMs);
      if (typeof timer.unref === 'function') timer.unref();
      entry.idleTimer = timer;
    }
  }
}

/**
 * Start a lightweight zero-dependency local HTTP dashboard server (`http://127.0.0.1:<port>`)
 * with live Server-Sent Events (`GET /api/events`) so Claude Code, Codex, and terminal users
 * see real-time UI updates whenever any Rulebook file changes on disk.
 *
 * @param {{
 *   port?: number,
 *   host?: string,
 *   defaultCwd?: string,
 *   openBrowser?: boolean,
 *   initialTab?: 'network' | 'hubs' | 'rules' | 'workspaces',
 *   focusHub?: string | null,
 *   debounceMs?: number,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 * @returns {Promise<{ ok: true, url: string, port: number, close: () => Promise<void> }>}
 */
export function startDashboardServer({
  port = 0,
  host = '127.0.0.1',
  defaultCwd = process.cwd(),
  openBrowser = true,
  initialTab = 'network',
  focusHub = null,
  debounceMs = 150,
  env = process.env,
} = {}) {
  const activeRepo = resolveRepoRoot(defaultCwd);
  const watchBus = createRulebookWatchBus({
    buildSnapshot: () => buildRulebookDashboardSnapshot({ defaultCwd, initialTab, focusHub, env }),
    defaultCwd,
    debounceMs,
    env,
  });
  /** @type {Set<import('node:http').ServerResponse>} */
  const sseClients = new Set();

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}`);

    if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html')) {
      const html = loadDashboardHtml(env);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(html);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      sseClients.add(res);

      const currentSnap = buildRulebookDashboardSnapshot({ defaultCwd, initialTab, focusHub, env });
      const sinceRev = reqUrl.searchParams.get('since') || String(req.headers['last-event-id'] || '') || null;
      res.write('retry: 1500\n');
      res.write(
        `id: ${currentSnap.revision}\nevent: ready\ndata: ${JSON.stringify({
          revision: currentSnap.revision,
          watchedDirs: watchBus.getWatchedDirCount(),
        })}\n\n`,
      );
      if (sinceRev && sinceRev !== currentSnap.revision) {
        res.write(
          `id: ${currentSnap.revision}\nevent: snapshot\ndata: ${JSON.stringify({
            revision: currentSnap.revision,
            changedFile: 'rulebook',
            changedScope: 'reconnect',
            snapshot: currentSnap,
          })}\n\n`,
        );
      }

      const unsub = watchBus.subscribe((payload) => {
        if (res.writableEnded || res.destroyed) return;
        res.write(`id: ${payload.revision}\nevent: snapshot\ndata: ${JSON.stringify(payload)}\n\n`);
      });

      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': heartbeat\n\n');
        }
      }, 15000);
      if (typeof heartbeat.unref === 'function') heartbeat.unref();

      const cleanupClient = () => {
        clearInterval(heartbeat);
        unsub();
        sseClients.delete(res);
      };
      req.once('close', cleanupClient);
      res.once('close', cleanupClient);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/dashboard') {
      const tab = /** @type {any} */ (reqUrl.searchParams.get('tab') || initialTab);
      const snap = buildRulebookDashboardSnapshot({
        defaultCwd,
        initialTab: tab,
        focusHub: reqUrl.searchParams.get('focusHub') || focusHub,
        env,
      });
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(snap));
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/action') {
      const chunks = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      let actionResult = { ok: true };

      if (body.action === 'sync') {
        if (globalLoadedSafe(env)) {
          pullHubRules({ scope: 'global', check: false, fetch: false, env });
          syncGlobal(env);
        }
        if (activeRepo && fs.existsSync(path.join(activeRepo, '.rules', 'config.json'))) {
          pullHubRules({ scope: 'project', repoRoot: activeRepo, check: false, fetch: false, env });
          applySync(activeRepo);
        }
        actionResult = { ok: true, message: 'Synchronized global and active project projections.' };
      } else if (body.action === 'optimize_safe') {
        const applied = applyOptimizations({ cwd: defaultCwd, safeOnly: true, env });
        actionResult = {
          ok: applied.ok,
          message: `Applied ${applied.appliedCount ?? 0} safe optimization(s) (score: ${applied.afterScorecard?.overallScore ?? 100}/100).`,
        };
      }

      watchBus.notifyManualMutation(body.action || 'action');
      const snapshot = buildRulebookDashboardSnapshot({ defaultCwd, initialTab, focusHub, env });
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ...actionResult, snapshot }));
      return;
    }

    res.statusCode = 404;
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      const url = `http://${host}:${boundPort}`;
      if (openBrowser) {
        tryOpenSystemBrowser(url);
      }
      resolve({
        ok: true,
        url,
        port: boundPort,
        close: () =>
          new Promise((done) => {
            watchBus.close();
            for (const client of sseClients) {
              try {
                client.end();
              } catch {
                // ignore
              }
            }
            sseClients.clear();
            server.close(() => done());
          }),
      });
    });
  });
}

function globalLoadedSafe(env) {
  try {
    return Boolean(loadGlobalConfig(env).config.global?.installed);
  } catch {
    return false;
  }
}
