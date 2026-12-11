#!/usr/bin/env node
// Unified lifecycle hook runner for Claude Code (hooks/hooks.json) and Google Antigravity (hooks.json):
//   - session-start: idempotent global + workspace bootstrap & drift auto-absorb
//   - post-tool:     detects direct edits to native harness files -> auto-absorbs + notifies user
//   - pre-tool:      deterministic canonical Policy enforcement (command & network rules)
import fs from 'node:fs';
import path from 'node:path';
import { absorbHarnessChanges } from '../lib/adopt.mjs';
import { classifyHarnessFile } from '../lib/adapters.mjs';
import { bootstrapRulebook } from '../lib/bootstrap.mjs';
import { resolveHarnessHomes, resolveRepoRoot } from '../lib/config.mjs';
import {
  evaluateCommandAgainstPolicies,
  evaluateNetworkAgainstPolicies,
  loadEffectivePolicies,
} from '../lib/policy.mjs';

function readStdinSafe() {
  try {
    if (process.stdin.isTTY) return '';
    return fs.readFileSync(0, 'utf8').trim();
  } catch {
    return '';
  }
}

function parseHookInput() {
  const raw = readStdinSafe();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function emitContext(harness, eventName, text) {
  if (!text) return;
  if (harness === 'claude') {
    process.stdout.write(
      `${JSON.stringify({
        hookSpecificOutput: {
          hookEventName: eventName,
          additionalContext: text,
        },
      })}\n`,
    );
  } else {
    process.stdout.write(`${text}\n`);
  }
}

function main() {
  const [event, ...rest] = process.argv.slice(2);
  let harness = 'claude';
  const hIdx = rest.indexOf('--harness');
  if (hIdx !== -1 && rest[hIdx + 1]) harness = rest[hIdx + 1];

  const payload = parseHookInput();
  const cwd = payload.cwd || process.cwd();
  const repoRoot = resolveRepoRoot(cwd);

  if (event === 'session-start') {
    if (process.env.RULEBOOK_NO_AUTO_BOOTSTRAP === '1') return;
    const res = bootstrapRulebook({
      scope: 'both',
      repoRoot: fs.existsSync(path.join(repoRoot, '.git')) ? repoRoot : null,
      auto: true,
    });
    if (res.notification) emitContext(harness, 'SessionStart', res.notification);
    return;
  }

  if (event === 'post-tool') {
    const input = payload.tool_input || payload.input || {};
    const target = input.file_path || input.Path || input.path || input.TargetFile || null;
    if (!target || typeof target !== 'string') return;
    const homes = resolveHarnessHomes();
    const info = classifyHarnessFile(target, { repoRoot, harnessHomes: homes });
    if (!info) return;
    const res = absorbHarnessChanges({
      scope: info.scope,
      repoRoot: info.scope === 'project' ? repoRoot : null,
      targetFiles: [target],
    });
    if (res.notification) emitContext(harness, 'PostToolUse', res.notification);
    return;
  }

  if (event === 'pre-tool') {
    const toolName = String(payload.tool_name || payload.tool || '').toLowerCase();
    const input = payload.tool_input || payload.input || {};
    const loaded = loadEffectivePolicies({ repoRoot });
    if (loaded.policies.length === 0) return;

    let evalRes = null;
    const cmd = input.command || input.CommandLine || null;
    const url = input.url || input.Url || null;

    if (cmd && (toolName === '' || toolName.includes('bash') || toolName.includes('command') || toolName.includes('shell'))) {
      evalRes = evaluateCommandAgainstPolicies(cmd, loaded.policies);
    } else if (url && (toolName.includes('fetch') || toolName.includes('web') || toolName.includes('url'))) {
      evalRes = evaluateNetworkAgainstPolicies(url, loaded.policies);
    }

    if (!evalRes || !evalRes.matched) return;
    const topMatch = evalRes.matches.find((m) => m.decision === evalRes.decision) || evalRes.matches[0];
    const reason = topMatch.justification
      ? `Rulebook policy "${topMatch.policyId}": ${topMatch.justification}`
      : `Rulebook policy "${topMatch.policyId}" enforced decision "${evalRes.decision}"`;

    if (evalRes.decision === 'deny') {
      if (harness === 'claude') {
        process.stdout.write(
          `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: reason,
            },
          })}\n`,
        );
      } else {
        process.stdout.write(`${JSON.stringify({ decision: 'deny', reason })}\n`);
      }
      return;
    }

    if (evalRes.decision === 'prompt') {
      if (harness === 'claude') {
        process.stdout.write(
          `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'ask',
              permissionDecisionReason: reason,
            },
          })}\n`,
        );
      } else {
        process.stdout.write(`${JSON.stringify({ decision: 'ask', reason })}\n`);
      }
    }
  }
}

try {
  main();
} catch {
  // Hooks fail open on unexpected internal errors to avoid deadlocking sessions
  process.exit(0);
}
