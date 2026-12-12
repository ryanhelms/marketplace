#!/usr/bin/env node
// Harness SPI v0.1 exec wire handler providing policy-guard@1 backed by Rulebook's canonical policy engine.
import fs from 'node:fs';
import {
  evaluateCommandAgainstPolicies,
  evaluateFileWriteAgainstPolicies,
  evaluateNetworkAgainstPolicies,
  loadEffectivePolicies,
} from '../lib/policy.mjs';

const PROVIDER_ID = 'rulebook-execpolicy';

function writeResp(payload) {
  process.stdout.write(`${JSON.stringify({ spi: '0.1', provider: PROVIDER_ID, ...payload })}\n`);
}

function mapDecision(dec) {
  if (dec === 'forbidden' || dec === 'deny') return 'deny';
  if (dec === 'prompt' || dec === 'ask') return 'ask';
  return 'allow';
}

function main() {
  const raw = fs.readFileSync(0, 'utf8').trim();
  let req;
  try {
    req = JSON.parse(raw || '{}');
  } catch (err) {
    writeResp({ id: 'req', ok: false, error: { code: 'INVALID_REQUEST', message: err.message, retryable: false } });
    return;
  }

  const reqId = req.id || 'req';
  const op = req.op || '';
  const params = req.params || {};
  const repoRoot = params.cwd || req.context?.workspace || null;

  try {
    if (op === 'spi.ping') {
      writeResp({ id: reqId, ok: true, result: { pong: true } });
      return;
    }

    if (op === 'evaluate-command') {
      if (typeof params.command !== 'string') {
        writeResp({ id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing string param "command"', retryable: false } });
        return;
      }
      const loaded = loadEffectivePolicies({ repoRoot, env: process.env });
      if (loaded.errors.length > 0) {
        writeResp({ id: reqId, ok: false, error: { code: 'INTERNAL', message: loaded.errors.join('; '), retryable: false } });
        return;
      }
      const ev = evaluateCommandAgainstPolicies(params.command, loaded.policies);
      const topMatch = ev.matches?.find((m) => m.decision === ev.decision) || ev.matches?.[0] || null;
      writeResp({
        id: reqId,
        ok: true,
        result: {
          decision: mapDecision(ev.decision),
          reason: topMatch?.justification || 'Allowed by Rulebook policy engine.',
          ruleId: topMatch?.policyId || 'rulebook-execpolicy-allow',
          provider: PROVIDER_ID,
          failClosed: true,
        },
      });
      return;
    }

    if (op === 'evaluate-network') {
      if (typeof params.url !== 'string' || !params.url.trim()) {
        writeResp({ id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing string param "url"', retryable: false } });
        return;
      }
      const loaded = loadEffectivePolicies({ repoRoot, env: process.env });
      if (loaded.errors.length > 0) {
        writeResp({ id: reqId, ok: false, error: { code: 'INTERNAL', message: loaded.errors.join('; '), retryable: false } });
        return;
      }
      const ev = evaluateNetworkAgainstPolicies(params.url, loaded.policies);
      const topMatch = ev.matches?.find((m) => m.decision === ev.decision) || ev.matches?.[0] || null;
      writeResp({
        id: reqId,
        ok: true,
        result: {
          decision: mapDecision(ev.decision),
          reason: topMatch?.justification || 'Allowed by Rulebook network policy engine.',
          ruleId: topMatch?.policyId || 'rulebook-execpolicy-network-allow',
          provider: PROVIDER_ID,
          failClosed: true,
        },
      });
      return;
    }

    if (op === 'evaluate-file-write') {
      if (typeof params.path !== 'string' || !params.path.trim()) {
        writeResp({ id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing string param "path"', retryable: false } });
        return;
      }
      const loaded = loadEffectivePolicies({ repoRoot, env: process.env });
      if (loaded.errors.length > 0) {
        writeResp({ id: reqId, ok: false, error: { code: 'INTERNAL', message: loaded.errors.join('; '), retryable: false } });
        return;
      }
      const ev = evaluateFileWriteAgainstPolicies(params.path, loaded.policies, { repoRoot });
      const topMatch = ev.matches?.find((m) => m.decision === ev.decision) || ev.matches?.[0] || null;
      writeResp({
        id: reqId,
        ok: true,
        result: {
          decision: mapDecision(ev.decision),
          reason: topMatch?.justification || 'Allowed by Rulebook file-write policy guard.',
          ruleId: topMatch?.policyId || 'rulebook-file-write-clean',
          provider: PROVIDER_ID,
          failClosed: true,
        },
      });
      return;
    }

    writeResp({
      id: reqId,
      ok: false,
      error: { code: 'UNSUPPORTED_OP', message: `Unsupported op "${op}"`, retryable: false },
    });
  } catch (err) {
    writeResp({
      id: reqId,
      ok: false,
      error: { code: 'INTERNAL', message: err.message || String(err), retryable: false },
    });
  }
}

main();
