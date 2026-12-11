#!/usr/bin/env node
// Unified zero-dependency CLI & MCP entrypoint for Crew (Node >= 22.18 native type stripping).

import { CrewFacade } from '../lib/core/facade.mts';
import { redactTextWithBuiltinRegex, scanTextForDlpFindings } from '../lib/core/pipeline.mts';
import { isDesignMode, isHarnessId, isRoleId, ROLE_IDS } from '../lib/core/types.mts';
import {
  handleAntigravityPreInvocationHook,
  handleClaudeUserPromptHook,
  MAX_HOOK_INPUT_BYTES,
} from '../lib/runtime/hook-runner.mts';
import { loadWorkspaceAndHubRules } from '../lib/runtime/hub-loader.mts';
import { startMcpServer } from '../lib/runtime/mcp-server.mts';
import { delegateDesignerToOpus, probeDesignerEnvironment } from '../lib/runtime/opus-bridge.mts';
import { probeWorkspaceWithSpi } from '../lib/runtime/repo-probe.mts';
import { createRuntimeDlpSanitizerPort, createSpiClientContainer } from '../lib/runtime/spi-port.mts';
import { registerCrewContextProvider, unregisterCrewContextProvider } from '../lib/runtime/spi-provider.mts';

interface ParsedFlags {
  readonly positional: string[];
  readonly flags: Record<string, string | boolean>;
}

function parseFlags(argv: readonly string[]): ParsedFlags {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function readFlagString(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  return typeof val === 'string' ? val : undefined;
}

async function readStdinBounded(maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) return '';
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function printHelp(): void {
  console.log(`crew — context-driven multi-harness Role Skills engine

Usage:
  crew mcp
  crew status [--repo <dir>]
  crew route "<prompt>" [--repo <dir>] [--harness claude|antigravity|codex|cli] [--paths a,b] [--roles r1,r2]
  crew compile <role> [--repo <dir>] [--paths a,b]
  crew brief <role> "<prompt>" [--repo <dir>] [--paths a,b]
  crew design "<prompt>" [--repo <dir>] [--mode helms-console|bespoke-hallmark|redesign|audit] [--permission plan|acceptEdits] [--effort high|xhigh] [--budget 2.00]
  crew audit <role> --content "<text>" [--repo <dir>] [--paths a,b]
  crew hook <claude-user-prompt|antigravity-pre-invocation>
  crew spi <register|unregister>

Roles: ${ROLE_IDS.join(', ')}`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'mcp') {
    startMcpServer();
    return;
  }

  if (command === 'spi') {
    const sub = rest[0];
    if (sub === 'register') {
      console.log(JSON.stringify(registerCrewContextProvider(), null, 2));
      return;
    }
    if (sub === 'unregister') {
      console.log(JSON.stringify(unregisterCrewContextProvider(), null, 2));
      return;
    }
    throw new Error('Usage: crew spi <register|unregister>');
  }

  if (command === 'hook') {
    const hookKind = rest[0];
    const stdinText = await readStdinBounded(MAX_HOOK_INPUT_BYTES);
    if (hookKind === 'claude-user-prompt') {
      process.stdout.write(`${JSON.stringify(handleClaudeUserPromptHook(stdinText))}\n`);
      return;
    }
    if (hookKind === 'antigravity-pre-invocation') {
      process.stdout.write(`${JSON.stringify(handleAntigravityPreInvocationHook(stdinText))}\n`);
      return;
    }
    process.stdout.write('{}\n');
    return;
  }

  const { positional, flags } = parseFlags(rest);
  const repoDir = readFlagString(flags, 'repo') ?? process.cwd();
  const pathsArg = readFlagString(flags, 'paths');
  const touchedPaths = pathsArg
    ? pathsArg
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
    : undefined;
  const facade = new CrewFacade();

  switch (command) {
    case 'status': {
      const workspace = await probeWorkspaceWithSpi(repoDir);
      const loaded = await loadWorkspaceAndHubRules(repoDir);
      const designerEnvironment = await probeDesignerEnvironment();
      console.log(
        JSON.stringify(
          {
            workspace,
            roles: facade.listRoles(),
            discoveredHubs: loaded.discoveredHubs,
            repoLocalRuleCount: loaded.repoLocalRuleCount,
            rulebookProvider: loaded.rulebookProvider,
            designerEnvironment,
          },
          null,
          2,
        ),
      );
      return;
    }

    case 'route': {
      const prompt = positional.join(' ').trim();
      if (!prompt) throw new Error('Usage: crew route "<prompt>"');
      const workspace = await probeWorkspaceWithSpi(repoDir, { extraTouchedPaths: touchedPaths });
      const harnessRaw = readFlagString(flags, 'harness');
      const rolesRaw = readFlagString(flags, 'roles');
      const forcedRoles = rolesRaw
        ? rolesRaw
            .split(',')
            .map((r) => r.trim())
            .filter(isRoleId)
        : undefined;
      const envelope = facade.routeTask(prompt, workspace, {
        sourceHarness: isHarnessId(harnessRaw) ? harnessRaw : 'cli',
        forcedRoles,
      });
      console.log(JSON.stringify(envelope, null, 2));
      return;
    }

    case 'compile': {
      const roleArg = positional[0];
      if (!isRoleId(roleArg)) throw new Error(`Invalid role. Expected one of: ${ROLE_IDS.join(', ')}`);
      const workspace = await probeWorkspaceWithSpi(repoDir, { extraTouchedPaths: touchedPaths });
      const loaded = await loadWorkspaceAndHubRules(repoDir);
      const policy = facade.compileRolePolicy(roleArg, workspace, {
        extraRules: loaded.rules,
        touchedPaths: touchedPaths ?? workspace.touchedPaths,
      });
      console.log(JSON.stringify(policy, null, 2));
      return;
    }

    case 'brief': {
      const roleArg = positional[0];
      const prompt = positional.slice(1).join(' ').trim();
      if (!isRoleId(roleArg) || !prompt) throw new Error('Usage: crew brief <role> "<prompt>"');
      const workspace = await probeWorkspaceWithSpi(repoDir, { extraTouchedPaths: touchedPaths });
      const loaded = await loadWorkspaceAndHubRules(repoDir);
      const briefing = facade.createRoleBrief({ role: roleArg, prompt, workspace, extraRules: loaded.rules });
      console.log(JSON.stringify(briefing, null, 2));
      return;
    }

    case 'design': {
      const prompt = positional.join(' ').trim();
      if (!prompt) throw new Error('Usage: crew design "<prompt>"');
      const workspace = await probeWorkspaceWithSpi(repoDir, { extraTouchedPaths: touchedPaths });
      const loaded = await loadWorkspaceAndHubRules(repoDir);
      const modeRaw = readFlagString(flags, 'mode');
      const permissionRaw = readFlagString(flags, 'permission');
      const effortRaw = readFlagString(flags, 'effort');
      const budgetRaw = readFlagString(flags, 'budget');
      const result = await delegateDesignerToOpus({
        facade,
        prompt,
        workspaceDir: repoDir,
        workspace,
        extraRules: loaded.rules,
        options: {
          mode: isDesignMode(modeRaw) ? modeRaw : undefined,
          permissionMode: permissionRaw === 'plan' || permissionRaw === 'acceptEdits' ? permissionRaw : undefined,
          effort:
            effortRaw === 'low' ||
            effortRaw === 'medium' ||
            effortRaw === 'high' ||
            effortRaw === 'xhigh' ||
            effortRaw === 'max'
              ? effortRaw
              : undefined,
          maxBudgetUsd: budgetRaw ? Number.parseFloat(budgetRaw) : undefined,
          runSloplint: Boolean(flags['sloplint']),
          targetPaths: touchedPaths,
        },
      });
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
      return;
    }

    case 'audit': {
      const roleArg = positional[0];
      const content = readFlagString(flags, 'content') ?? '';
      if (!isRoleId(roleArg)) throw new Error(`Invalid role. Expected one of: ${ROLE_IDS.join(', ')}`);
      const workspace = await probeWorkspaceWithSpi(repoDir, { extraTouchedPaths: touchedPaths });
      const spi = createSpiClientContainer({ workspaceRoot: repoDir });
      const dlpPort = createRuntimeDlpSanitizerPort(spi, {
        scanText: (text, channel) => scanTextForDlpFindings(text, channel),
        redactText: (text, replacement) => redactTextWithBuiltinRegex(text, replacement),
      });
      const audit = await facade.auditHandoffWithDlp(
        {
          role: roleArg,
          content,
          touchedPaths: touchedPaths ?? workspace.touchedPaths,
          workspace,
        },
        dlpPort,
      );
      console.log(JSON.stringify(audit, null, 2));
      if (!audit.ok) process.exitCode = 1;
      return;
    }

    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
