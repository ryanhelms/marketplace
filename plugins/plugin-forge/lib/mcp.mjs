// Zero-dependency JSON-RPC 2.0 stdio MCP server for plugin-forge.
import fs from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { addSite, initPlugin } from './scaffold.mjs';
import { bumpVersion } from './version.mjs';
import { auditPlugin, deployPlan } from './audit.mjs';
import { syncDeps, syncRules } from './sync.mjs';
import { configureRepoDeploy, setupRepoGithub, validateRepoDeploy } from './deploy.mjs';
import { checkDocs, initDocs } from './docs.mjs';
import { registerPluginLifecycleProvider } from './spi-port.mjs';

const PKG = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
const SERVER_INFO = { name: 'plugin-forge', version: PKG.version };
const PROTOCOL_VERSION = '2025-06-18';

export const TOOLS = [
  {
    name: 'forge_init_plugin',
    description:
      'Scaffold a new multi-harness plugin repository (Claude Code, Codex, Antigravity) with vendor.json, canonical OKF 0.2 docs/, tracked .githooks/pre-commit docs-sync hook, self-contained local GitHub deploy workflows, a versioned React+Vite Cloudflare static website built on @ryanhelms/tokens, @ryanhelms/ui, and @ryanhelms/docs, repo-specific deploy.config.json, and preinstalled rulebook synced to ryanhelms/plugin-site-rulebook-hub.',
    inputSchema: {
      type: 'object',
      properties: {
        target_dir: { type: 'string', description: 'Target directory path for the new plugin repo.' },
        name: { type: 'string', description: 'Lowercase kebab-case plugin name.' },
        display_name: { type: 'string', description: 'Human-readable display name.' },
        description: { type: 'string', description: 'One- or two-sentence description.' },
        author: { type: 'string', description: 'GitHub owner/author (default: ryanhelms).' },
        custom_domain: { type: 'string', description: 'Optional Cloudflare custom domain (e.g. my-plugin.helms.ai).' },
        with_site: { type: 'boolean', description: 'Include React+Vite Cloudflare static website at site/ (default: true).' },
        with_rulebook: { type: 'boolean', description: 'Preinstall rulebook subscribed to plugin-site-rulebook-hub (default: true).' },
        dry_run: { type: 'boolean', description: 'Preview files without writing.' },
      },
      required: ['target_dir', 'name'],
    },
  },
  {
    name: 'forge_add_site',
    description:
      'Add a self-contained, versioned React+Vite Cloudflare Workers Static Assets website (site/) built on @ryanhelms/tokens, @ryanhelms/ui, and @ryanhelms/docs to an existing plugin repository, installing .githooks/pre-commit and automatically configuring deploy.config.json, wrangler.jsonc, plugin.site.json, local GitHub workflows, and synced rulebook.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to current working directory).' },
        custom_domain: { type: 'string', description: 'Optional Cloudflare custom domain (e.g. rulebook.helms.ai).' },
        worker_name: { type: 'string', description: 'Optional Cloudflare Worker name override.' },
        overwrite: { type: 'boolean', description: 'Overwrite existing site files (default: false).' },
        with_rulebook: { type: 'boolean', description: 'Subscribe/sync plugin-site-rulebook-hub rules (default: true).' },
        dry_run: { type: 'boolean', description: 'Preview without writing.' },
      },
    },
  },
  {
    name: 'forge_configure_deploy',
    description:
      'Automatically replace all templated deployment values across deploy.config.json, wrangler.jsonc, plugin.site.json, package.json, index.html, and local .github/workflows/deploy-site.yml + sync-ryanhelms-deps.yml with repo-specific values, then validate immediately. Call before first deployment.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Repository directory (defaults to cwd).' },
        plugin_name: { type: 'string', description: 'Optional plugin slug override (auto-inferred from .claude-plugin/plugin.json or repo).' },
        display_name: { type: 'string', description: 'Optional human-readable plugin title.' },
        repository: { type: 'string', description: 'Optional GitHub repo URL override (auto-inferred from git origin).' },
        worker_name: { type: 'string', description: 'Optional Cloudflare Worker name override (default: <plugin>-site).' },
        custom_domain: { type: 'string', description: 'Optional Cloudflare custom domain (e.g. my-plugin.helms.ai).' },
        org_dep_dirs: { type: 'array', items: { type: 'string' }, description: 'Directories to scan in local sync-ryanhelms-deps.yml.' },
        commit_mode: { type: 'string', description: '"pr" (default for plugin repos) or "direct" (default for standalone site repos).' },
        dry_run: { type: 'boolean', description: 'Preview configuration without modifying files.' },
      },
    },
  },
  {
    name: 'forge_validate_deploy',
    description:
      'Autonomously validate all local deployment configuration (deploy.config.json, wrangler.jsonc, plugin.site.json, package.json, .npmrc, parent plugin manifest parity, local GitHub workflows, .github/dependabot.yml, rulebook sync, and optional GitHub Actions secrets, Dependabot secrets, and @ryanhelms/* package visibility). When ok is true (needsUserAction: false), proceed without interrupting the user.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Repository directory (defaults to cwd).' },
        allow_template: { type: 'boolean', description: 'Allow sentinel placeholders (only for ryanhelms/plugin-site-template itself).' },
        check_secrets: { type: 'boolean', description: 'Also verify GitHub Actions secrets, Dependabot secrets, and @ryanhelms/* package visibility via gh CLI.' },
        skip_rulebook: { type: 'boolean', description: 'Skip embedded .rules/sync.mjs --check.' },
      },
    },
  },
  {
    name: 'forge_setup_github',
    description:
      'Automatically provision missing GitHub Actions secrets (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, PACKAGES_READ_TOKEN, optional APP_PRIVATE_KEY) and Dependabot secrets (PACKAGES_READ_TOKEN) from the private AES-256-GCM encrypted vault (ryanhelms/plugin-deploy-vault), then re-validate.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Repository directory (defaults to cwd).' },
        mode: { type: 'string', description: '"auto" (default), "dispatch" (trigger vault GitHub Actions workflow — zero local keys needed), "local" (in-memory decrypt with FORGE_VAULT_KEY), or "env".' },
        force: { type: 'boolean', description: 'Overwrite existing secrets (for rotation).' },
        include_vendor: { type: 'boolean', description: 'Explicitly include or exclude APP_PRIVATE_KEY (auto-detected from vendor.yml by default).' },
        wait: { type: 'boolean', description: 'Wait for vault workflow dispatch and re-validate secrets (default: true).' },
        dry_run: { type: 'boolean', description: 'Preview provisioning plan without mutating GitHub secrets.' },
      },
    },
  },
  {
    name: 'forge_bump_version',
    description:
      'Bump SemVer in lockstep across .claude-plugin/plugin.json, .codex-plugin/plugin.json, .antigravity-plugin/plugin.json, package.json, site/package.json, and site/plugin.site.json.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to cwd).' },
        bump: { type: 'string', description: 'patch | minor | major | explicit X.Y.Z semver.' },
        release_note: { type: 'string', description: 'Optional release ledger note to prepend in site/plugin.site.json.' },
        dry_run: { type: 'boolean', description: 'Preview without modifying files.' },
      },
      required: ['bump'],
    },
  },
  {
    name: 'forge_audit',
    description:
      'Audit a plugin repository for manifest version parity, vendor.json hygiene, README install instructions, rulebook hub sync, local deployment config validation, and optional strict claude plugin validate.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to cwd).' },
        run_validate: { type: 'boolean', description: 'Also execute staged claude plugin validate --strict (default: false).' },
        check_secrets: { type: 'boolean', description: 'Also verify required GitHub secrets via gh CLI (default: false).' },
      },
    },
  },
  {
    name: 'forge_sync_rules',
    description:
      'Check or synchronize canonical .rules/ projections across 1-to-many subscribed/inherited Rulebook v3 hubs (optionally migrating legacy v1/v2 configs to v3 and fetching upstream updates).',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Repository directory (defaults to cwd).' },
        check: { type: 'boolean', description: 'Check drift without writing files.' },
        fetch: { type: 'boolean', description: 'Fetch latest upstream commits across all subscribed/inherited hubs before syncing.' },
        migrate: {
          type: 'boolean',
          description: 'Migrate legacy v1/v2 .rules/config.json, .rules/local.json, and hub-lock.json to Rulebook v3 (hubs[]) and refresh embedded .rules/sync.mjs before syncing.',
        },
      },
    },
  },
  {
    name: 'forge_sync_deps',
    description:
      'Check or update @ryanhelms/* org npm dependencies (@ryanhelms/tokens, @ryanhelms/ui, @ryanhelms/docs, @ryanhelms/okf, @ryanhelms/mcp-kit) in package.json and site/package.json to their latest GitHub Packages versions.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Repository directory (defaults to cwd).' },
        dirs: { type: 'array', items: { type: 'string' }, description: 'Relative directories to scan (default: [".", "site"]).' },
        dry_run: { type: 'boolean', description: 'Report available updates without modifying package.json.' },
      },
    },
  },
  {
    name: 'forge_deploy_plan',
    description:
      'Inspect git branch/status, local deployment validation, audit findings, and required secrets to return a concrete deployment plan.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to cwd).' },
        check_secrets: { type: 'boolean', description: 'Also verify required GitHub secrets via gh CLI (default: false).' },
      },
    },
  },
  {
    name: 'forge_init_docs',
    description:
      'Initialize a canonical OKF 0.2 docs/ bundle (index.md, log.md, getting-started/) compatible with @ryanhelms/docs without moving or altering protected plugin runtime assets.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to cwd).' },
        name: { type: 'string', description: 'Optional plugin slug override.' },
        display_name: { type: 'string', description: 'Optional display name override.' },
        description: { type: 'string', description: 'Optional plugin summary.' },
        custom_domain: { type: 'string', description: 'Optional deployed custom domain (e.g. my-plugin.helms.ai).' },
        docs_root: { type: 'string', description: 'Relative docs root (default: "docs").' },
        overwrite: { type: 'boolean', description: 'Overwrite existing OKF docs files (default: false).' },
        dry_run: { type: 'boolean', description: 'Preview files without writing.' },
      },
    },
  },
  {
    name: 'forge_check_docs',
    description:
      'Validate canonical OKF 0.2 docs/ conformance (and mounted OKF knowledge bases) plus enforce the vendor.json-aware loose-documentation hygiene gate.',
    inputSchema: {
      type: 'object',
      properties: {
        repo_dir: { type: 'string', description: 'Plugin repository directory (defaults to cwd).' },
        docs_root: { type: 'string', description: 'Optional docs root override.' },
      },
    },
  },
];

export function executeTool(name, args = {}) {
  const cwd = args.repo_dir || process.cwd();
  switch (name) {
    case 'forge_init_plugin':
      return initPlugin({
        targetDir: args.target_dir,
        name: args.name,
        displayName: args.display_name,
        description: args.description,
        author: args.author,
        customDomain: args.custom_domain,
        withSite: args.with_site ?? true,
        withRulebook: args.with_rulebook ?? true,
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_add_site':
      return addSite({
        repoDir: cwd,
        customDomain: args.custom_domain || '',
        workerName: args.worker_name || '',
        overwrite: Boolean(args.overwrite),
        withRulebook: args.with_rulebook ?? true,
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_configure_deploy':
      return configureRepoDeploy({
        repoDir: cwd,
        pluginName: args.plugin_name,
        displayName: args.display_name,
        repository: args.repository,
        workerName: args.worker_name,
        customDomain: args.custom_domain,
        orgDepDirs: args.org_dep_dirs,
        commitMode: args.commit_mode,
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_validate_deploy':
      return validateRepoDeploy({
        repoDir: cwd,
        allowTemplate: Boolean(args.allow_template),
        checkSecrets: Boolean(args.check_secrets),
        skipRulebook: Boolean(args.skip_rulebook),
      });
    case 'forge_setup_github':
      return setupRepoGithub({
        repoDir: cwd,
        mode: args.mode || 'auto',
        force: Boolean(args.force),
        includeVendor: args.include_vendor,
        wait: args.wait ?? true,
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_bump_version':
      return bumpVersion({
        repoDir: cwd,
        bump: args.bump,
        releaseNote: args.release_note || '',
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_audit':
      return auditPlugin({
        repoDir: cwd,
        runValidate: Boolean(args.run_validate),
        checkSecrets: Boolean(args.check_secrets),
      });
    case 'forge_sync_rules':
      return syncRules({
        repoDir: cwd,
        check: Boolean(args.check),
        fetch: Boolean(args.fetch),
        migrate: Boolean(args.migrate),
      });
    case 'forge_sync_deps':
      return syncDeps({
        repoDir: cwd,
        dirs: Array.isArray(args.dirs) && args.dirs.length > 0 ? args.dirs : ['.', 'site'],
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_deploy_plan':
      return deployPlan({
        repoDir: cwd,
        checkSecrets: Boolean(args.check_secrets),
      });
    case 'forge_init_docs':
      return initDocs({
        repoDir: cwd,
        name: args.name,
        displayName: args.display_name,
        description: args.description,
        customDomain: args.custom_domain,
        docsRoot: args.docs_root || 'docs',
        overwrite: Boolean(args.overwrite),
        dryRun: Boolean(args.dry_run),
      });
    case 'forge_check_docs':
      return checkDocs({
        repoDir: cwd,
        docsRoot: args.docs_root,
      });
    default:
      throw new Error(`Unknown tool "${name}"`);
  }
}

export function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'tools/call') {
    try {
      const output = executeTool(params?.name, params?.arguments ?? {});
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          isError: output?.ok === false,
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: err.message }, null, 2) }],
          isError: true,
        },
      };
    }
  }

  if (id !== undefined) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }
  return null;
}

export function serveMcp() {
  try {
    registerPluginLifecycleProvider({ env: process.env });
  } catch {
    // Non-fatal if SPI home is read-only
  }
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`,
      );
      return;
    }
    const response = handleJsonRpcMessage(parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}
