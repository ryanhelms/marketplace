#!/usr/bin/env node
// Harness SPI v0.2 exec wire handler providing plugin-lifecycle@0.1 backed by plugin-forge.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPlugin } from '../lib/audit.mjs';
import { configureRepoDeploy, validateRepoDeploy } from '../lib/deploy.mjs';
import { initPlugin } from '../lib/scaffold.mjs';
import { vendorPlugin } from '../lib/sync.mjs';
import { bumpVersion } from '../lib/version.mjs';

const PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PLUGIN_PKG = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));
const PROVIDER_ID = 'plugin-forge';
const CONTRACT_ID = 'plugin-lifecycle@0.1';

function writeResp(payload) {
  process.stdout.write(`${JSON.stringify({ spi: '0.2', provider: PROVIDER_ID, ...payload })}\n`);
}

function fail(id, code, message, retryable = false) {
  writeResp({ id, ok: false, error: { code, message, retryable } });
}

function requireNonEmptyString(params, key) {
  const val = params?.[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

export function handlePluginLifecycleRequest(req, { env = process.env } = {}) {
  const reqId = req?.id || 'req';
  const op = String(req?.op || '');
  const params = req?.params && typeof req.params === 'object' ? req.params : {};

  if (op === 'spi.ping') {
    return {
      id: reqId,
      ok: true,
      result: { pong: true, provider: PROVIDER_ID, contract: CONTRACT_ID, version: PLUGIN_PKG.version },
    };
  }

  if (op === 'audit') {
    const repoRoot = requireNonEmptyString(params, 'repoRoot');
    if (!repoRoot) {
      return { id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string param "repoRoot"', retryable: false } };
    }
    const res = auditPlugin({ repoDir: repoRoot, runValidate: Boolean(params.strict), env });
    const findings = [
      ...(res.errors || []).map((msg) => ({ code: 'AUDIT_ERROR', severity: 'error', message: String(msg), file: null })),
      ...(res.warnings || []).map((msg) => ({ code: 'AUDIT_WARNING', severity: 'warn', message: String(msg), file: null })),
    ];
    return {
      id: reqId,
      ok: true,
      result: {
        ok: Boolean(res.ok),
        plugin: res.plugin ?? null,
        version: res.version ?? null,
        findings,
      },
    };
  }

  if (op === 'validate-deploy') {
    const repoRoot = requireNonEmptyString(params, 'repoRoot');
    if (!repoRoot) {
      return { id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string param "repoRoot"', retryable: false } };
    }
    const res = validateRepoDeploy({
      repoDir: repoRoot,
      siteDir: typeof params.siteDir === 'string' && params.siteDir.trim() ? params.siteDir.trim() : null,
    });
    return {
      id: reqId,
      ok: true,
      result: {
        ok: Boolean(res.ok),
        errors: Array.isArray(res.errors) ? res.errors.map(String) : [],
        warnings: Array.isArray(res.warnings) ? res.warnings.map(String) : [],
      },
    };
  }

  if (op === 'scaffold') {
    const name = requireNonEmptyString(params, 'name');
    const dir = requireNonEmptyString(params, 'dir');
    if (!name || !dir) {
      return {
        id: reqId,
        ok: false,
        error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string params "name" and "dir"', retryable: false },
      };
    }
    const template = typeof params.template === 'string' ? params.template : null;
    const res = initPlugin({
      targetDir: dir,
      name,
      description: typeof params.description === 'string' ? params.description : '',
      withSite: template !== 'no-site' && template !== 'minimal',
      withRulebook: template !== 'no-rulebook',
      env,
    });
    return {
      id: reqId,
      ok: true,
      result: {
        ok: Boolean(res.ok),
        outDir: res.repoDir || path.resolve(dir),
        createdFiles: Array.isArray(res.createdFiles) ? res.createdFiles : [],
      },
    };
  }

  if (op === 'configure-deploy') {
    const repoRoot = requireNonEmptyString(params, 'repoRoot');
    if (!repoRoot) {
      return { id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string param "repoRoot"', retryable: false } };
    }
    const res = configureRepoDeploy({
      repoDir: repoRoot,
      customDomain: typeof params.domain === 'string' ? params.domain : undefined,
      dryRun: Boolean(params.dryRun),
    });
    return {
      id: reqId,
      ok: true,
      result: {
        ok: Boolean(res.ok),
        updatedFiles: Array.isArray(res.filesUpdated) ? res.filesUpdated : [],
        summary: res.dryRun
          ? 'Dry run verified'
          : res.ok
            ? `Configured deploy for ${res.config?.pluginName || path.basename(path.resolve(repoRoot))}`
            : res.error || 'Deploy configuration failed',
      },
    };
  }

  if (op === 'bump-version') {
    const repoRoot = requireNonEmptyString(params, 'repoRoot');
    const version = requireNonEmptyString(params, 'version');
    if (!repoRoot || !version) {
      return {
        id: reqId,
        ok: false,
        error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string params "repoRoot" and "version"', retryable: false },
      };
    }
    const res = bumpVersion({ repoDir: repoRoot, bump: version, dryRun: Boolean(params.dryRun) });
    if (!res.ok) {
      return {
        id: reqId,
        ok: false,
        error: { code: 'INVALID_PARAMS', message: res.error || 'Version bump failed', retryable: false },
      };
    }
    return {
      id: reqId,
      ok: true,
      result: {
        ok: true,
        oldVersion: res.from || '',
        newVersion: res.to || version,
        updatedFiles: Array.isArray(res.updated) ? res.updated.map((u) => u.file) : [],
      },
    };
  }

  if (op === 'vendor') {
    const repoRoot = requireNonEmptyString(params, 'repoRoot');
    if (!repoRoot) {
      return { id: reqId, ok: false, error: { code: 'INVALID_PARAMS', message: 'Missing non-empty string param "repoRoot"', retryable: false } };
    }
    const res = vendorPlugin({ repoDir: repoRoot, checkOnly: Boolean(params.checkOnly) });
    return {
      id: reqId,
      ok: true,
      result: {
        ok: Boolean(res.ok),
        vendoredCount: Number(res.vendoredCount || 0),
        updatedFiles: Array.isArray(res.updatedFiles) ? res.updatedFiles : [],
      },
    };
  }

  return {
    id: reqId,
    ok: false,
    error: { code: 'UNSUPPORTED_OP', message: `Unsupported op "${op}"`, retryable: false },
  };
}

function main() {
  const raw = fs.readFileSync(0, 'utf8').trim();
  let req;
  try {
    req = JSON.parse(raw || '{}');
  } catch (err) {
    fail('req', 'INVALID_REQUEST', err.message, false);
    return;
  }

  try {
    writeResp(handlePluginLifecycleRequest(req, { env: process.env }));
  } catch (err) {
    fail(req?.id || 'req', 'INTERNAL', err?.message || String(err), false);
  }
}

const isEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntry) {
  main();
}
