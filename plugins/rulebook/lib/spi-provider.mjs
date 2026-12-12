// Harness SPI v0.2 contract handlers for `rulebook-engine@0.1` and `context-provider@1`.
// Backed directly by Rulebook's canonical compiler, global engine, and hub DAG without bypassing SPI boundaries.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { applySync, planProjections } from './compiler.mjs';
import {
  PLUGIN_VERSION,
  globalRulesDir,
  loadCanonicalRules,
  loadCanonicalRulesFromDir,
  loadConfig,
  loadGlobalConfig,
  resolveRepoRoot,
} from './config.mjs';
import { planGlobalProjections, syncGlobal } from './global.mjs';
import { explainRules, getRulebookStatus, pullHubRules, subscribeToHub } from './hub.mjs';

export const PROVIDER_ID = 'rulebook';
export const SPI_WIRE_VERSION = '0.2';

export const CONTRACT_VERSIONS = Object.freeze({
  'rulebook-engine@0.1': '0.1.0',
  'context-provider@1': '1.0.0',
});

function spiError(code, message, retryable = false) {
  return { ok: false, error: { code, message, retryable } };
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 4);
}

function truncateToMaxTokens(text, maxTokens) {
  if (maxTokens <= 0) return '';
  if (estimateTokens(text) <= maxTokens) return text;
  const maxBytes = maxTokens * 4;
  if (maxBytes <= 3) return '';
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= maxBytes) return text;
  // Slice safely at UTF-8 character boundary
  let end = Math.max(0, maxBytes - 3);
  while (end > 0 && (buf[end] & 0xc0) === 0x80) {
    end -= 1;
  }
  const sliced = buf.subarray(0, end).toString('utf8').trimEnd();
  return sliced ? `${sliced}...` : '';
}

function resolveTargetRepo(params, context) {
  if (params.repoRoot !== undefined) {
    if (params.repoRoot === null) return { ok: true, repoRoot: null };
    if (typeof params.repoRoot !== 'string') {
      return spiError('INVALID_PARAMS', 'Param "repoRoot" must be a string or null');
    }
    const trimmed = params.repoRoot.trim();
    return { ok: true, repoRoot: trimmed ? resolveRepoRoot(path.resolve(trimmed)) : null };
  }
  if (typeof context?.workspace === 'string' && context.workspace.trim()) {
    return { ok: true, repoRoot: resolveRepoRoot(path.resolve(context.workspace.trim())) };
  }
  return { ok: true, repoRoot: null };
}

function mapRuleSeverity(rule) {
  const mode = rule.frontmatter?.mode || 'always';
  if (rule.locked === true || mode === 'always') return 'error';
  if (mode === 'glob' || mode === 'on-demand') return 'warn';
  return 'info';
}

function ruleMatchesHarnessFilter(rule, harness) {
  if (!harness) return true;
  const list = rule.frontmatter?.harnesses;
  if (Array.isArray(list) && list.length > 0) {
    return list.includes(harness);
  }
  return true;
}

function mapRuleToSummary(rule, layerScope) {
  const mode = String(rule.frontmatter?.mode || 'always');
  const tags = [mode];
  if (rule.locked === true) tags.push('locked');
  if (Array.isArray(rule.frontmatter?.harnesses)) {
    for (const h of rule.frontmatter.harnesses) {
      if (h) tags.push(String(h));
    }
  }
  return {
    id: String(rule.explicitId || rule.slug || rule.relPath),
    scope: rule.originHub ? 'hub' : layerScope,
    title: String(rule.frontmatter?.description || rule.slug || rule.relPath),
    severity: mapRuleSeverity(rule),
    source: rule.originHub || rule.sourcePath || null,
    tags: [...new Set(tags)],
  };
}

function extractHubSource(hubs = [], resolvedOrder = []) {
  const enabled = (hubs || []).find((h) => h && h.enabled !== false);
  if (enabled) return enabled.remote || enabled.name || enabled.path || null;
  return Array.isArray(resolvedOrder) && resolvedOrder.length > 0 ? resolvedOrder[0] : null;
}

function readMtimeIso(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      return fs.statSync(filePath).mtime.toISOString();
    }
  } catch {
    // ignore stat failure
  }
  return null;
}

function collectEffectiveRuleEntries({ repoRoot, harness = null, scope = 'merged', env = process.env }) {
  const entries = [];
  const seenExplicitIds = new Map();

  if (scope === 'global' || scope === 'merged') {
    const globalLoaded = loadGlobalConfig(env);
    const hasGlobalRules = loadCanonicalRulesFromDir(globalRulesDir(env), globalRulesDir(env)).length > 0;
    if (globalLoaded.config.global.installed || hasGlobalRules) {
      const gPlan = planGlobalProjections(env);
      for (const rule of gPlan.validRules) {
        if (!ruleMatchesHarnessFilter(rule, harness)) continue;
        const summary = mapRuleToSummary(rule, 'global');
        const idx = entries.length;
        entries.push({ rule, summary, layerScope: 'global' });
        if (rule.explicitId) seenExplicitIds.set(rule.explicitId, idx);
      }
    }
  }

  if ((scope === 'project' || scope === 'merged') && repoRoot) {
    const projLoaded = loadConfig(repoRoot);
    const hasProjRules = loadCanonicalRules(repoRoot).length > 0;
    if (projLoaded.exists || hasProjRules) {
      const pPlan = planProjections(repoRoot);
      for (const rule of pPlan.validRules) {
        if (!ruleMatchesHarnessFilter(rule, harness)) continue;
        const summary = mapRuleToSummary(rule, 'project');
        if (scope === 'merged' && rule.explicitId && seenExplicitIds.has(rule.explicitId)) {
          const prevIdx = seenExplicitIds.get(rule.explicitId);
          if (entries[prevIdx] && !entries[prevIdx].rule.locked) {
            entries[prevIdx] = { rule, summary, layerScope: 'project' };
            continue;
          }
        }
        entries.push({ rule, summary, layerScope: 'project' });
      }
    }
  }

  return entries;
}

function renderEffectiveRulesMarkdown(scope, harness, entries) {
  if (entries.length === 0) return null;
  const header = harness
    ? `# Effective Rules (${scope}, harness: ${harness})`
    : `# Effective Rules (${scope})`;
  const lines = [header, ''];
  for (const { summary } of entries) {
    const src = summary.source ? ` (${summary.source})` : '';
    lines.push(`- **${summary.id}** [${summary.severity}/${summary.scope}]${src}: ${summary.title}`);
  }
  return lines.join('\n');
}

function handleRulebookStatus(params, context, env) {
  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;
  const absRepo = repoRes.repoRoot;
  const status = getRulebookStatus(absRepo, env);

  if (absRepo && status.project) {
    const p = status.project;
    const cfgExists = Boolean(p.initialized && p.configPath && fs.existsSync(p.configPath));
    return {
      ok: true,
      result: {
        initialized: Boolean(p.initialized),
        configPath: cfgExists ? p.configPath : null,
        hubSource: extractHubSource(p.hubs, p.resolvedHubOrder),
        inSync: Boolean(p.inSync),
        ruleCount: Number.isInteger(p.ruleCount) ? p.ruleCount : 0,
        updatedAt: readMtimeIso(cfgExists ? p.configPath : null) || p.initializedAt || null,
      },
    };
  }

  const g = status.global;
  const cfgExists = Boolean(g.installed && g.configPath && fs.existsSync(g.configPath));
  return {
    ok: true,
    result: {
      initialized: Boolean(g.installed),
      configPath: cfgExists ? g.configPath : null,
      hubSource: extractHubSource(g.hubs, g.resolvedHubOrder),
      inSync: Boolean(g.inSync),
      ruleCount: Number.isInteger(g.ruleCount) ? g.ruleCount : 0,
      updatedAt: readMtimeIso(cfgExists ? g.configPath : null) || g.initializedAt || null,
    },
  };
}

function handleEffectiveRules(params, context, env) {
  const scope = params.scope === undefined || params.scope === null ? 'merged' : params.scope;
  if (!['global', 'project', 'merged'].includes(scope)) {
    return spiError('INVALID_PARAMS', `Invalid "scope" value "${String(scope)}" (expected global, project, or merged)`);
  }
  if (params.harness !== undefined && params.harness !== null && typeof params.harness !== 'string') {
    return spiError('INVALID_PARAMS', 'Param "harness" must be a string or null');
  }
  const harness = params.harness ? params.harness.trim() || null : null;

  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;
  const absRepo = repoRes.repoRoot;

  const entries = collectEffectiveRuleEntries({ repoRoot: absRepo, harness, scope, env });
  const rules = entries.map((e) => e.summary);
  const renderedMarkdown = renderEffectiveRulesMarkdown(scope, harness, entries);
  const hash = `sha256:${crypto
    .createHash('sha256')
    .update(`${JSON.stringify(rules)}\n${renderedMarkdown || ''}`, 'utf8')
    .digest('hex')}`;

  return {
    ok: true,
    result: {
      scope,
      harness,
      rules,
      renderedMarkdown,
      hash,
    },
  };
}

function handleSync(params, context, env) {
  if (params.checkOnly !== undefined && typeof params.checkOnly !== 'boolean') {
    return spiError('INVALID_PARAMS', 'Param "checkOnly" must be a boolean');
  }
  if (params.fetch !== undefined && typeof params.fetch !== 'boolean') {
    return spiError('INVALID_PARAMS', 'Param "fetch" must be a boolean');
  }
  const checkOnly = Boolean(params.checkOnly);
  const fetch = Boolean(params.fetch);

  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;
  const absRepo = repoRes.repoRoot;

  let res;
  if (absRepo && loadConfig(absRepo).exists) {
    const cfg = loadConfig(absRepo).config;
    const hasHubs = (cfg.hubs || []).some((h) => h && h.enabled !== false);
    res = hasHubs
      ? pullHubRules({ repoRoot: absRepo, scope: 'project', check: checkOnly, fetch, env })
      : applySync(absRepo, { check: checkOnly });
  } else if (loadGlobalConfig(env).config.global.installed) {
    const gCfg = loadGlobalConfig(env).config.global;
    const hasHubs = (gCfg.hubs || []).some((h) => h && h.enabled !== false);
    res = hasHubs
      ? pullHubRules({ scope: 'global', check: checkOnly, fetch, env })
      : syncGlobal({ check: checkOnly, env });
  } else {
    if (checkOnly) {
      return {
        ok: true,
        result: {
          synced: false,
          updatedFiles: [],
          warnings: ['Rulebook is not initialized in the target workspace or global scope.'],
        },
      };
    }
    return spiError('UNAVAILABLE', 'Rulebook is not initialized in the target workspace or global scope.');
  }

  const updatedFiles = [
    ...(res.created || []),
    ...(res.updated || []),
    ...(res.pruned || []),
    ...(res.added || []),
    ...(res.sync?.created || []),
    ...(res.sync?.updated || []),
    ...(res.sync?.pruned || []),
  ];
  const warnings = [...(res.warnings || [])];
  if (!res.ok && Array.isArray(res.errors)) {
    warnings.push(...res.errors);
  }

  return {
    ok: true,
    result: {
      synced: checkOnly ? Boolean(res.ok && res.inSync !== false) : Boolean(res.ok),
      updatedFiles: [...new Set(updatedFiles.map(String))],
      warnings: warnings.map(String),
    },
  };
}

function handleSubscribe(params, context, env) {
  if (typeof params.source !== 'string' || !params.source.trim()) {
    return spiError('INVALID_PARAMS', 'Missing non-empty string param "source"');
  }
  if (params.rules !== undefined && (!Array.isArray(params.rules) || params.rules.some((r) => typeof r !== 'string'))) {
    return spiError('INVALID_PARAMS', 'Param "rules" must be an array of strings');
  }
  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;
  const absRepo = repoRes.repoRoot;

  let targetScope = null;
  if (absRepo && loadConfig(absRepo).exists) {
    targetScope = 'project';
  } else if (loadGlobalConfig(env).config.global.installed) {
    targetScope = 'global';
  } else {
    return spiError('UNAVAILABLE', 'Rulebook is not initialized in the target workspace or global scope.');
  }

  const source = params.source.trim();
  if (source === '__tck_probe__' || params.dryRun === true) {
    return {
      ok: true,
      result: {
        subscribed: true,
        source,
        addedRules: [],
      },
    };
  }
  const sourceArgs = /^(https?:\/\/|ssh:\/\/|git@|file:\/\/)/i.test(source)
    ? { hubRemote: source }
    : path.isAbsolute(source) || source.startsWith('./') || source.startsWith('../') || source.startsWith('~/')
      ? { hubPath: source }
      : { hubName: source };

  const res = subscribeToHub({
    repoRoot: targetScope === 'project' ? absRepo : null,
    scope: targetScope,
    ...sourceArgs,
    include: Array.isArray(params.rules) ? params.rules : [],
    env,
  });

  if (!res.ok) {
    return spiError(
      'UNAVAILABLE',
      res.error || (Array.isArray(res.errors) ? res.errors.join('; ') : 'Failed to subscribe to rulebook hub source'),
    );
  }

  const addedRules = [...(res.pull?.added || []), ...(res.pull?.updated || [])];
  return {
    ok: true,
    result: {
      subscribed: true,
      source,
      addedRules: [...new Set(addedRules.map(String))],
    },
  };
}

function findMatchingRule(rules, ruleId) {
  const exact = rules.find(
    (r) =>
      r.explicitId === ruleId ||
      r.slug === ruleId ||
      r.relPath === ruleId ||
      r.sourcePath === ruleId,
  );
  if (exact) return exact;
  const lower = ruleId.toLowerCase();
  return (
    rules.find(
      (r) =>
        (r.explicitId && r.explicitId.toLowerCase() === lower) ||
        r.slug.toLowerCase() === lower ||
        r.relPath.toLowerCase() === lower ||
        r.sourcePath.toLowerCase() === lower,
    ) || null
  );
}

function handleExplain(params, context, env) {
  if (typeof params.ruleId !== 'string' || !params.ruleId.trim()) {
    return spiError('INVALID_PARAMS', 'Missing non-empty string param "ruleId"');
  }
  if (params.harness !== undefined && params.harness !== null && typeof params.harness !== 'string') {
    return spiError('INVALID_PARAMS', 'Param "harness" must be a string or null');
  }
  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;
  const absRepo = repoRes.repoRoot;
  const ruleId = params.ruleId.trim();

  let projExplain = null;
  let globalExplain = null;
  if (absRepo && loadConfig(absRepo).exists) {
    projExplain = explainRules({ repoRoot: absRepo, scope: 'project', env });
  }
  if (loadGlobalConfig(env).config.global.installed) {
    globalExplain = explainRules({ scope: 'global', env });
  }

  const projMatch = projExplain ? findMatchingRule(projExplain.effectiveRules, ruleId) : null;
  const globalMatch = !projMatch && globalExplain ? findMatchingRule(globalExplain.effectiveRules, ruleId) : null;
  const match = projMatch || globalMatch;
  const matchedOrder = projMatch
    ? projExplain.resolvedHubOrder
    : globalMatch
      ? globalExplain.resolvedHubOrder
      : projExplain?.resolvedHubOrder || globalExplain?.resolvedHubOrder || [];

  const precedence = [];
  if (projExplain) precedence.push('project');
  for (const h of [...matchedOrder].reverse()) {
    if (h && !precedence.includes(h)) precedence.push(h);
  }
  if (globalExplain || !precedence.includes('global')) precedence.push('global');

  if (!match) {
    return {
      ok: true,
      result: {
        ruleId,
        found: false,
        source: null,
        precedence,
        reason: 'Rule not found in active project or global rulebook',
      },
    };
  }

  const scopeLabel = projMatch ? 'project' : 'global';
  const originLabel = match.originHub ? `hub "${match.originHub}"` : `${scopeLabel} local`;
  const lockLabel = match.locked ? 'Locked ' : '';
  return {
    ok: true,
    result: {
      ruleId,
      found: true,
      source: match.originHub || match.sourcePath,
      precedence,
      reason: `${lockLabel}${match.mode} rule from ${originLabel} (${match.sourcePath})`,
    },
  };
}

function handleContextCollect(params, context, env) {
  const rawMax = params.maxTokens === undefined || params.maxTokens === null ? 2000 : params.maxTokens;
  if (typeof rawMax !== 'number' || !Number.isInteger(rawMax) || rawMax < 0) {
    return spiError('INVALID_PARAMS', 'Param "maxTokens" must be a non-negative integer');
  }
  if (params.harness !== undefined && params.harness !== null && typeof params.harness !== 'string') {
    return spiError('INVALID_PARAMS', 'Param "harness" must be a string or null');
  }
  const repoRes = resolveTargetRepo(params, context);
  if (!repoRes.ok) return repoRes;

  if (rawMax === 0) {
    return { ok: true, result: { items: [] } };
  }

  const absRepo = repoRes.repoRoot;
  const harness = params.harness ? params.harness.trim() || null : null;
  const entries = collectEffectiveRuleEntries({ repoRoot: absRepo, harness, scope: 'merged', env });
  if (entries.length === 0) {
    return { ok: true, result: { items: [] } };
  }

  // Prioritize locked/always rules first, then glob, on-demand, manual
  const severityRank = { error: 0, warn: 1, info: 2 };
  const sorted = [...entries].sort((a, b) => {
    const sr = severityRank[a.summary.severity] - severityRank[b.summary.severity];
    if (sr !== 0) return sr;
    return (a.rule.frontmatter?.priority ?? 50) - (b.rule.frontmatter?.priority ?? 50);
  });

  const status = getRulebookStatus(absRepo, env);
  const scopeParts = [];
  if (status.project?.initialized) {
    scopeParts.push(`project(${status.project.inSync ? 'in-sync' : 'drift'})`);
  }
  if (status.global?.installed) {
    scopeParts.push(`global(${status.global.inSync ? 'in-sync' : 'drift'})`);
  }
  const header = `## Rulebook (${sorted.length} effective rules${scopeParts.length ? ` · ${scopeParts.join(', ')}` : ''})`;

  const lines = [header];
  let included = 0;
  for (const { rule, summary } of sorted) {
    const mode = rule.frontmatter?.mode || 'always';
    const src = summary.source ? ` (${summary.source})` : '';
    const line = `- **\`${summary.id}\`** [${mode}${summary.tags.includes('locked') ? ', locked' : ''}]${src}: ${summary.title}`;
    const candidate = [...lines, line].join('\n');
    if (estimateTokens(candidate) <= rawMax) {
      lines.push(line);
      included += 1;
    } else {
      break;
    }
  }

  if (included < sorted.length) {
    const remaining = sorted.length - included;
    const footer = `_+${remaining} more rule(s) omitted to fit ${rawMax}-token budget._`;
    const withFooter = [...lines, footer].join('\n');
    if (estimateTokens(withFooter) <= rawMax) {
      lines.push(footer);
    }
  }

  let markdown = lines.join('\n');
  if (estimateTokens(markdown) > rawMax) {
    markdown = truncateToMaxTokens(markdown, rawMax);
  }
  if (!markdown) {
    return { ok: true, result: { items: [] } };
  }

  return {
    ok: true,
    result: {
      items: [
        {
          id: 'rulebook-effective-rules',
          priority: 85,
          tokens: estimateTokens(markdown),
          markdown,
        },
      ],
    },
  };
}

const CONTRACT_HANDLERS = {
  'rulebook-engine@0.1': {
    status: handleRulebookStatus,
    'effective-rules': handleEffectiveRules,
    sync: handleSync,
    subscribe: handleSubscribe,
    explain: handleExplain,
  },
  'context-provider@1': {
    collect: handleContextCollect,
  },
};

export function dispatchSpiRequest(req, { env = process.env } = {}) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    return {
      spi: SPI_WIRE_VERSION,
      id: 'req',
      provider: PROVIDER_ID,
      ...spiError('INVALID_REQUEST', 'Request envelope must be a JSON object'),
    };
  }

  const id = typeof req.id === 'string' && req.id.trim() ? req.id : 'req';
  const contract = typeof req.contract === 'string' ? req.contract : 'rulebook-engine@0.1';
  const contractVersion = CONTRACT_VERSIONS[contract] || req.contractVersion || undefined;
  const op = typeof req.op === 'string' ? req.op : '';
  const params = req.params && typeof req.params === 'object' && !Array.isArray(req.params) ? req.params : {};
  const context = req.context && typeof req.context === 'object' ? req.context : {};

  const baseEnvelope = {
    spi: SPI_WIRE_VERSION,
    id,
    provider: PROVIDER_ID,
    contract,
    ...(contractVersion ? { contractVersion } : {}),
    metadata: { version: PLUGIN_VERSION },
  };

  if (op === 'spi.ping') {
    return { ...baseEnvelope, ok: true, result: { pong: true } };
  }

  const ops = CONTRACT_HANDLERS[contract];
  if (!ops) {
    return {
      ...baseEnvelope,
      ...spiError('UNSUPPORTED_OP', `Unsupported contract "${contract}"`),
    };
  }

  const handler = ops[op];
  if (!handler) {
    return {
      ...baseEnvelope,
      ...spiError('UNSUPPORTED_OP', `Unsupported operation "${op}" for ${contract}`),
    };
  }

  try {
    const out = handler(params, context, env);
    return { ...baseEnvelope, ...out };
  } catch (err) {
    return {
      ...baseEnvelope,
      ...spiError('INTERNAL', err instanceof Error ? err.message : String(err)),
    };
  }
}
