// Runtime Rulebook Hub Loader:
// Reads target repository `.rules/` + `.rules/hub/*/` and optional local rulebook hub checkouts
// (`plugin-site-rulebook-hub`, `plugin-rulebook-hub`) into canonical `RuleDocument` entries.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RoleId, RuleDocument, RuleMode, RuleSourceKind } from '../core/types.mts';

const ALL_ROLES: readonly RoleId[] = [
  'architect',
  'designer',
  'planner',
  'coder',
  'reviewer',
  'security-auditor',
  'docs-steward',
];

interface ParsedFrontmatter {
  readonly description: string;
  readonly mode: RuleMode;
  readonly priority: number;
  readonly paths: readonly string[];
  readonly overrides?: string | undefined;
}

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseRuleMarkdown(raw: string): {
  readonly frontmatter: ParsedFrontmatter;
  readonly title: string;
  readonly directives: readonly string[];
} {
  let body = raw;
  let description = '';
  let mode: RuleMode = 'always';
  let priority = 50;
  const paths: string[] = [];
  let overrides: string | undefined;

  if (raw.startsWith('---\n') || raw.startsWith('---\r\n')) {
    const endIdx = raw.indexOf('\n---', 4);
    if (endIdx > 0) {
      const fmBlock = raw.slice(4, endIdx);
      body = raw.slice(endIdx + 4).trimStart();
      let inPaths = false;
      for (const line of fmBlock.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (inPaths && trimmed.startsWith('- ')) {
          paths.push(stripQuotes(trimmed.slice(2)));
          continue;
        }
        inPaths = false;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx <= 0) continue;
        const key = trimmed.slice(0, colonIdx).trim();
        const val = trimmed.slice(colonIdx + 1).trim();
        if (key === 'description') {
          description = stripQuotes(val);
        } else if (key === 'mode') {
          const cleaned = stripQuotes(val);
          if (cleaned === 'always' || cleaned === 'glob' || cleaned === 'on-demand' || cleaned === 'manual') {
            mode = cleaned;
          }
        } else if (key === 'priority') {
          const parsed = Number.parseInt(val, 10);
          if (Number.isFinite(parsed)) priority = parsed;
        } else if (key === 'overrides') {
          overrides = stripQuotes(val);
        } else if (key === 'paths') {
          if (val.startsWith('[') && val.endsWith(']')) {
            for (const part of val.slice(1, -1).split(',')) {
              const p = stripQuotes(part);
              if (p) paths.push(p);
            }
          } else {
            inPaths = true;
          }
        }
      }
    }
  }

  const headingMatch = /^#\s+(.+)$/m.exec(body);
  const title = headingMatch?.[1]?.trim() ?? 'Rule';

  const directives: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const bulletMatch = /^\s*(?:-|\d+\.)\s+(.+)$/.exec(line);
    if (bulletMatch?.[1]) {
      directives.push(bulletMatch[1].trim());
    }
    if (directives.length >= 12) break;
  }

  return {
    frontmatter: {
      description,
      mode,
      priority,
      paths,
      ...(overrides ? { overrides } : {}),
    },
    title,
    directives,
  };
}

function inferRolesAndTags(relPath: string, text: string): { readonly roles: readonly RoleId[]; readonly tags: readonly string[] } {
  const combined = `${relPath}\n${text}`.toLowerCase();
  const roles = new Set<RoleId>();
  const tags = new Set<string>();

  if (/security|secret|vault|sha-256|token/.test(combined)) {
    roles.add('security-auditor');
    roles.add('reviewer');
    roles.add('planner');
    roles.add('coder');
    tags.add('security');
    tags.add('secrets');
  }
  if (/helms-console-ui|@ryanhelms\/tokens|@ryanhelms\/ui|accessibility|css/.test(combined)) {
    roles.add('designer');
    roles.add('architect');
    roles.add('coder');
    roles.add('planner');
    tags.add('helms-ui');
    tags.add('ui');
    tags.add('tokens');
  }
  if (/okf|docs-code-parity|documentation|pre-commit|rulebook-sync/.test(combined)) {
    roles.add('docs-steward');
    roles.add('planner');
    roles.add('coder');
    roles.add('reviewer');
    tags.add('docs');
    tags.add('okf');
    tags.add('parity');
  }
  if (/plugin-authoring|vendor\.json|marketplace/.test(combined)) {
    roles.add('architect');
    roles.add('coder');
    roles.add('docs-steward');
    roles.add('security-auditor');
    tags.add('plugin');
  }
  if (/react-vite|vitest|cloudflare/.test(combined)) {
    roles.add('coder');
    roles.add('planner');
    roles.add('designer');
    tags.add('vite');
    tags.add('site');
  }
  if (/typescript|strict|erasable/.test(combined)) {
    roles.add('architect');
    roles.add('planner');
    roles.add('coder');
    roles.add('reviewer');
    tags.add('typescript');
  }
  if (/gof|eip|atomic|architect/.test(combined)) {
    roles.add('architect');
    roles.add('planner');
    roles.add('coder');
    roles.add('reviewer');
    tags.add('architecture');
  }

  if (roles.size === 0) {
    for (const r of ALL_ROLES) roles.add(r);
    tags.add('core');
  }

  return { roles: [...roles], tags: [...tags] };
}

function walkMarkdownFiles(dir: string, rootDir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'hub' || ent.name === '.git' || ent.name === 'node_modules') continue;
      walkMarkdownFiles(full, rootDir, out);
    } else if (ent.isFile() && ent.name.endsWith('.md')) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

function loadRulesFromDir(
  rulesRoot: string,
  source: RuleSourceKind,
  packName: string,
): RuleDocument[] {
  const files = walkMarkdownFiles(rulesRoot, rulesRoot);
  const docs: RuleDocument[] = [];
  for (const relPath of files) {
    const absPath = path.join(rulesRoot, relPath);
    try {
      const raw = fs.readFileSync(absPath, 'utf8');
      const parsed = parseRuleMarkdown(raw);
      const inferred = inferRolesAndTags(relPath, `${parsed.title}\n${parsed.frontmatter.description}`);
      docs.push({
        id: `${source}:${relPath}`,
        relPath,
        title: parsed.title,
        description: parsed.frontmatter.description || parsed.title,
        source,
        mode: parsed.frontmatter.mode,
        priority: parsed.frontmatter.priority,
        paths: parsed.frontmatter.paths,
        roles: inferred.roles,
        packs: [packName],
        tags: inferred.tags,
        ...(parsed.frontmatter.overrides ? { overrides: parsed.frontmatter.overrides } : {}),
        directives: parsed.directives,
      });
    } catch {
      // skip unreadable rule files cleanly
    }
  }
  return docs;
}

export interface DiscoveredHubInfo {
  readonly name: 'plugin-site-rulebook-hub' | 'plugin-rulebook-hub';
  readonly location: string;
  readonly ruleCount: number;
}

export interface LoadedHubContext {
  readonly rules: readonly RuleDocument[];
  readonly discoveredHubs: readonly DiscoveredHubInfo[];
  readonly repoLocalRuleCount: number;
}

function discoverExternalHubDirs(env: NodeJS.ProcessEnv): readonly { readonly name: 'plugin-site-rulebook-hub' | 'plugin-rulebook-hub'; readonly dir: string }[] {
  const found: { name: 'plugin-site-rulebook-hub' | 'plugin-rulebook-hub'; dir: string }[] = [];
  const candidatesByName: Record<'plugin-site-rulebook-hub' | 'plugin-rulebook-hub', string[]> = {
    'plugin-site-rulebook-hub': [],
    'plugin-rulebook-hub': [],
  };

  if (env['CREW_HUB_ROOT']) {
    for (const name of ['plugin-site-rulebook-hub', 'plugin-rulebook-hub'] as const) {
      candidatesByName[name].push(path.join(env['CREW_HUB_ROOT'], name));
    }
  }

  // Check rulebook global hub registry (~/.config/rulebook/config.json) when present.
  const rulebookConfigPath = path.join(
    env['RULEBOOK_HOME'] || path.join(env['XDG_CONFIG_HOME'] || path.join(os.homedir(), '.config'), 'rulebook'),
    'config.json',
  );
  if (fs.existsSync(rulebookConfigPath)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(rulebookConfigPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const hubsObj = (parsed as Record<string, unknown>)['hubs'];
        if (hubsObj && typeof hubsObj === 'object' && !Array.isArray(hubsObj)) {
          for (const name of ['plugin-site-rulebook-hub', 'plugin-rulebook-hub'] as const) {
            const entry = (hubsObj as Record<string, unknown>)[name];
            if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>)['path'] === 'string') {
              candidatesByName[name].push(String((entry as Record<string, unknown>)['path']));
            }
          }
        }
      }
    } catch {
      // ignore invalid global config
    }
  }

  // Standard checkout convention relative to user's home directory (no hardcoded user names).
  const home = os.homedir();
  for (const name of ['plugin-site-rulebook-hub', 'plugin-rulebook-hub'] as const) {
    candidatesByName[name].push(path.join(home, 'GitHub', 'ryanhelms', name));
    candidatesByName[name].push(path.join(home, 'github', 'ryanhelms', name));
  }

  for (const name of ['plugin-site-rulebook-hub', 'plugin-rulebook-hub'] as const) {
    for (const candidate of candidatesByName[name]) {
      const rulesDir = path.join(candidate, 'rules');
      if (fs.existsSync(path.join(candidate, 'rulebook-hub.json')) && fs.existsSync(rulesDir)) {
        found.push({ name, dir: rulesDir });
        break;
      }
    }
  }

  return found;
}

export function loadWorkspaceAndHubRules(repoDir: string, env: NodeJS.ProcessEnv = process.env): LoadedHubContext {
  const absRepo = path.resolve(repoDir);
  const rules: RuleDocument[] = [];
  const discoveredHubs: DiscoveredHubInfo[] = [];

  // 1. External registered/checked-out hubs
  for (const hub of discoverExternalHubDirs(env)) {
    const loaded = loadRulesFromDir(hub.dir, hub.name, hub.name);
    rules.push(...loaded);
    discoveredHubs.push({ name: hub.name, location: path.basename(path.dirname(hub.dir)), ruleCount: loaded.length });
  }

  // 2. Materialized hubs inside target repo `.rules/hub/<name>/`
  const materializedHubRoot = path.join(absRepo, '.rules', 'hub');
  if (fs.existsSync(materializedHubRoot)) {
    for (const ent of fs.readdirSync(materializedHubRoot, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const source: RuleSourceKind =
        ent.name === 'plugin-rulebook-hub' ? 'plugin-rulebook-hub' : 'plugin-site-rulebook-hub';
      const loaded = loadRulesFromDir(path.join(materializedHubRoot, ent.name), source, ent.name);
      rules.push(...loaded);
    }
  }

  // 3. Target repo local `.rules/*.md` (highest precedence, including overrides)
  const repoLocalDir = path.join(absRepo, '.rules');
  const repoLocalRules = fs.existsSync(repoLocalDir)
    ? loadRulesFromDir(repoLocalDir, 'repo-local', 'repo-local')
    : [];
  rules.push(...repoLocalRules);

  return {
    rules,
    discoveredHubs,
    repoLocalRuleCount: repoLocalRules.length,
  };
}
