#!/usr/bin/env node
// Unified strict TypeScript CLI and MCP stdio entrypoint for Northstar.
// Runs natively on Node 22.18+ / Node 24+ with zero runtime dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { parseRegistryMarkdown } from '../lib/core/registry-codec.mts';
import { renderSidebar, renderSwarmStatement, renderTrajectoryTemplate } from '../lib/core/renderers.mts';
import {
  CORE_VERSION,
  DEFAULT_AUTONOMY_MODE,
  DEFAULT_PEER_MODE,
  STANDARD_LABELS,
  type AutonomyMode,
  type PeerMode,
  type RoadmapRegistry,
  type RoadmapRegistryInput,
  normalizeStep,
} from '../lib/core/types.mts';
import { NorthstarRuntimeFacade, detectEnvironment, detectRepo } from '../lib/runtime/github-adapter.mts';
import { serveAgentBusExtension } from '../lib/runtime/agent-bus-extension.mts';
import { serveMcp } from '../lib/runtime/mcp-server.mts';

function parseFlags(argv: readonly string[]): { readonly positionals: string[]; readonly flags: Record<string, string | boolean> } {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function loadRegistryFile(filePath: string): RoadmapRegistry {
  const abs = path.resolve(filePath);
  const raw = fs.readFileSync(abs, 'utf8');
  if (abs.endsWith('.json')) {
    const parsed = JSON.parse(raw) as RoadmapRegistryInput;
    return {
      schema_version: parsed.schema_version ?? 1,
      repo: parsed.repo ?? 'owner/repo',
      last_run_at: parsed.last_run_at ?? new Date().toISOString(),
      last_analyzed_sha: parsed.last_analyzed_sha ?? null,
      autonomy_mode: parsed.autonomy_mode ?? DEFAULT_AUTONOMY_MODE,
      north_stars: [...(parsed.north_stars ?? [])],
      steps: (parsed.steps ?? []).map((s) => normalizeStep(s)),
    };
  }
  return parseRegistryMarkdown(raw);
}

function printHelp(): void {
  console.log(`northstar v${CORE_VERSION} — Autonomous tri-agent roadmap, trajectory & webhook router

Usage:
  northstar mcp
  northstar extension
  northstar status [--repo <owner/name>] [--repo-path <dir>]
  northstar init [--repo <owner/name>] [--repo-path <dir>] [--vision <text>] [--dry-run] [--no-push]
  northstar harvest [--repo <owner/name>] [--repo-path <dir>] [--limit <n>]
  northstar validate --file <Roadmap-Registry.md|registry.json>
  northstar render --file <Roadmap-Registry.md|registry.json> [--out-dir <dir>]
  northstar sync --file <Roadmap-Registry.md|registry.json> [--mode full-auto|wiki-auto|review] [--project <num>] [--dry-run]
  northstar swarm-statement [--repo <owner/name>] [--mode full-auto|wiki-auto|review] [--peer-mode hybrid|bus-only|cli-only] [--focus <text>] [--project <num>] [--json]
  northstar webhook-route --event <github-event> --file <payload.json> [--delivery-id <uuid>]
  northstar template <trajectory|sidebar|labels> [--repo <owner/name>]
`);
}

async function main(): Promise<void> {
  const { positionals, flags } = parseFlags(process.argv.slice(2));
  const cmd = positionals[0];
  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  if (cmd === 'mcp') {
    await serveMcp(process.stdin, process.stdout, { defaultCwd: process.cwd() });
    return;
  }

  if (cmd === 'extension') {
    const spoolPath =
      typeof flags.spool === 'string' ? path.resolve(flags.spool) : process.env.NORTHSTAR_EXTENSION_SPOOL || undefined;
    await serveAgentBusExtension(process.stdin, process.stdout, { spoolPath });
    return;
  }

  const runtime = new NorthstarRuntimeFacade();

  if (cmd === 'status') {
    const repoPath = typeof flags['repo-path'] === 'string' ? path.resolve(flags['repo-path']) : process.cwd();
    console.log(
      JSON.stringify(
        {
          ok: true,
          version: CORE_VERSION,
          defaultAutonomyMode: DEFAULT_AUTONOMY_MODE,
          environment: detectEnvironment(),
          repo: detectRepo(repoPath, typeof flags.repo === 'string' ? flags.repo : null),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === 'init') {
    const result = runtime.initRepository({
      repoPath: typeof flags['repo-path'] === 'string' ? path.resolve(flags['repo-path']) : process.cwd(),
      repo: typeof flags.repo === 'string' ? flags.repo : null,
      vision: typeof flags.vision === 'string' ? flags.vision : '',
      dryRun: Boolean(flags['dry-run']),
      pushWiki: !flags['no-push'],
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'harvest') {
    const result = runtime.harvest({
      repoPath: typeof flags['repo-path'] === 'string' ? path.resolve(flags['repo-path']) : process.cwd(),
      repo: typeof flags.repo === 'string' ? flags.repo : null,
      commitLimit: typeof flags.limit === 'string' ? Number.parseInt(flags.limit, 10) : 40,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'validate') {
    if (typeof flags.file !== 'string') {
      console.error('Error: --file <path> is required');
      process.exitCode = 1;
      return;
    }
    const result = runtime.core.validate(loadRegistryFile(flags.file));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'render') {
    if (typeof flags.file !== 'string') {
      console.error('Error: --file <path> is required');
      process.exitCode = 1;
      return;
    }
    const rendered = runtime.core.renderWikiBundle(loadRegistryFile(flags.file));
    if (!rendered.ok) {
      console.error(JSON.stringify(rendered, null, 2));
      process.exitCode = 1;
      return;
    }
    if (typeof flags['out-dir'] === 'string') {
      const outDir = path.resolve(flags['out-dir']);
      fs.mkdirSync(outDir, { recursive: true });
      for (const [name, content] of Object.entries(rendered.files)) {
        fs.writeFileSync(path.join(outDir, name), content, 'utf8');
      }
      console.log(JSON.stringify({ ok: true, outDir, files: Object.keys(rendered.files) }, null, 2));
    } else {
      console.log(rendered.files['Roadmap.md']);
    }
    return;
  }

  if (cmd === 'sync') {
    if (typeof flags.file !== 'string') {
      console.error('Error: --file <path> is required');
      process.exitCode = 1;
      return;
    }
    const reg = loadRegistryFile(flags.file);
    const result = runtime.syncAllSurfaces({
      repoPath: typeof flags['repo-path'] === 'string' ? path.resolve(flags['repo-path']) : process.cwd(),
      repo: typeof flags.repo === 'string' ? flags.repo : reg.repo,
      registry: reg,
      autonomyMode: (typeof flags.mode === 'string' ? flags.mode : DEFAULT_AUTONOMY_MODE) as AutonomyMode,
      projectNumber: typeof flags.project === 'string' ? flags.project : null,
      dryRun: Boolean(flags['dry-run']),
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'swarm-statement') {
    const bundle = runtime.core.buildSwarmBundle({
      repo: typeof flags.repo === 'string' ? flags.repo : 'auto-detect',
      autonomyMode: (typeof flags.mode === 'string' ? flags.mode : DEFAULT_AUTONOMY_MODE) as AutonomyMode,
      peerMode: (typeof flags['peer-mode'] === 'string' ? flags['peer-mode'] : DEFAULT_PEER_MODE) as PeerMode,
      focusPrompt: typeof flags.focus === 'string' ? flags.focus : undefined,
      projectNumber: typeof flags.project === 'string' ? flags.project : 'auto',
    });
    if (flags.json) console.log(JSON.stringify(bundle, null, 2));
    else console.log(renderSwarmStatement(bundle.config));
    return;
  }

  if (cmd === 'webhook-route') {
    if (typeof flags.event !== 'string' || typeof flags.file !== 'string') {
      console.error('Error: --event <name> and --file <payload.json> are required');
      process.exitCode = 1;
      return;
    }
    const rawBody = fs.readFileSync(path.resolve(flags.file), 'utf8');
    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    const decision = await runtime.core.routeWebhook({
      event: flags.event,
      deliveryId: typeof flags['delivery-id'] === 'string' ? flags['delivery-id'] : `cli-${Date.now()}`,
      rawBody,
      payload,
    });
    console.log(JSON.stringify(decision, null, 2));
    if (!decision.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'template') {
    const kind = positionals[1];
    if (kind === 'trajectory') {
      console.log(renderTrajectoryTemplate({ repo: typeof flags.repo === 'string' ? flags.repo : 'owner/repo' }));
    } else if (kind === 'sidebar') {
      console.log(renderSidebar());
    } else if (kind === 'labels') {
      console.log(JSON.stringify(STANDARD_LABELS, null, 2));
    } else {
      console.error('Unknown template kind. Expected: trajectory | sidebar | labels');
      process.exitCode = 1;
    }
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exitCode = 1;
});
