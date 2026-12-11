// Repo-local deployment configurator, GitHub secret bootstrapper, and pre-deploy validator
// wrappers for plugin-forge. Uses the template's canonical scripts so standalone website repos
// and plugin repos with site/ share one exact validation and vault-provisioning contract.
import fs from 'node:fs';
import path from 'node:path';
import {
  configureDeploy,
  renderDependabotConfig,
  renderLocalDeployWorkflow,
  renderLocalSyncDepsWorkflow,
} from '../templates/site/scripts/configure-deploy.mjs';
import { setupGithubDeploy } from '../templates/site/scripts/setup-github-deploy.mjs';
import { resolveRepoSlug, validateDeployConfig } from '../templates/site/scripts/validate-deploy-config.mjs';
import { SecretProviderPort } from './spi-port.mjs';

export { renderDependabotConfig, renderLocalDeployWorkflow, renderLocalSyncDepsWorkflow };

export function resolveSiteDir(repoDir) {
  const absRepo = path.resolve(repoDir);
  const subSite = path.join(absRepo, 'site');
  if (fs.existsSync(path.join(subSite, 'package.json')) || fs.existsSync(path.join(subSite, 'deploy.config.json'))) {
    return subSite;
  }
  if (fs.existsSync(path.join(absRepo, 'deploy.config.json')) || fs.existsSync(path.join(absRepo, 'plugin.site.json'))) {
    return absRepo;
  }
  return null;
}

export function configureRepoDeploy({
  repoDir,
  pluginName,
  displayName,
  repository,
  marketplace,
  marketplaceAlias,
  workerName,
  customDomain,
  orgDepDirs,
  commitMode,
  dryRun = false,
}) {
  const siteDir = resolveSiteDir(repoDir);
  if (!siteDir) {
    return {
      ok: false,
      error: `No plugin website found in ${path.resolve(repoDir)} (expected site/ or standalone deploy.config.json). Run forge_add_site first.`,
    };
  }
  try {
    return configureDeploy({
      siteDir,
      pluginName,
      displayName,
      repository,
      marketplace,
      marketplaceAlias,
      workerName,
      customDomain,
      orgDepDirs,
      commitMode,
      dryRun,
    });
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      siteDir,
    };
  }
}

export function validateRepoDeploy({
  repoDir,
  siteDir: requestedSiteDir = null,
  allowTemplate = false,
  checkSecrets = false,
  skipRulebook = false,
}) {
  const absRepo = path.resolve(repoDir);
  const siteDir = requestedSiteDir ? path.resolve(absRepo, requestedSiteDir) : resolveSiteDir(absRepo);
  if (!siteDir || !fs.existsSync(siteDir)) {
    return {
      ok: false,
      needsConfiguration: true,
      needsUserAction: true,
      error: `No plugin website found in ${absRepo} (expected site/ or standalone deploy.config.json).`,
      errors: ['No plugin website directory found'],
      warnings: [],
      checks: [],
    };
  }
  return validateDeployConfig({
    siteDir,
    allowTemplate,
    checkSecrets,
    skipRulebook,
  });
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export function setupRepoGithub({
  repoDir,
  mode = 'auto',
  force = false,
  includeVendor,
  wait = true,
  dryRun = false,
  vaultFile,
  env = process.env,
  secretProvider = null,
}) {
  const absRepo = path.resolve(repoDir);
  const siteDir = resolveSiteDir(absRepo);
  if (!siteDir) {
    return {
      ok: false,
      error: `No plugin website found in ${absRepo} (expected site/ or standalone deploy.config.json). Run forge_add_site first.`,
    };
  }

  // Consult secret-provider@0.1 SPI before falling back to local vault/env defaults.
  if (mode === 'auto' || mode === 'spi') {
    const secretPort = new SecretProviderPort({ env, workspaceRoot: absRepo, provider: secretProvider });
    if (secretPort.hasProvider()) {
      const deployCfg = readJsonSafe(path.join(siteDir, 'deploy.config.json')) || {};
      const repoSlug = resolveRepoSlug(absRepo, deployCfg);
      const hasVendorWf = fs.existsSync(path.join(absRepo, '.github', 'workflows', 'vendor.yml'));
      const wantVendor = includeVendor !== undefined ? Boolean(includeVendor) : hasVendorWf;
      const baseSecrets = Array.isArray(deployCfg.requiredSecrets)
        ? deployCfg.requiredSecrets
        : ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'PACKAGES_READ_TOKEN'];
      const targetSecretNames = [...new Set([...baseSecrets, ...(wantVendor ? ['APP_PRIVATE_KEY'] : [])])];

      const healthRes = secretPort.health({ namespace: 'plugin-deploy' });
      if (!healthRes.ok || !healthRes.result?.ok) {
        return {
          ok: false,
          failClosed: true,
          mode: 'spi',
          contract: 'secret-provider@0.1',
          provider: healthRes.provider || secretPort.resolvedProviderId(),
          backend: healthRes.result?.backend || null,
          health: healthRes.result || null,
          error:
            healthRes.error?.message ||
            `Secret provider "${secretPort.resolvedProviderId()}" reported status "${healthRes.result?.status || 'unavailable'}" (fail-closed).`,
        };
      }

      const provisionRes = secretPort.provision({
        names: targetSecretNames,
        target: repoSlug || path.basename(absRepo),
        namespace: 'plugin-deploy',
        environment: 'github',
        dryRun: Boolean(dryRun),
      });
      if (provisionRes.ok && provisionRes.result?.provisioned) {
        return {
          ok: true,
          dryRun: Boolean(dryRun),
          mode: 'spi-provision',
          contract: 'secret-provider@0.1',
          provider: provisionRes.provider,
          transport: provisionRes.transport,
          backend: healthRes.result.backend,
          repoSlug: repoSlug || null,
          includeVendor: wantVendor,
          provisioned: provisionRes.result.names,
          target: provisionRes.result.target,
          message: provisionRes.result.message || null,
        };
      }
      if (!provisionRes.ok && provisionRes.error?.code !== 'UNSUPPORTED_OP') {
        return {
          ok: false,
          failClosed: true,
          mode: 'spi-provision',
          contract: 'secret-provider@0.1',
          provider: provisionRes.provider,
          error: provisionRes.error?.message || 'Secret provider provision failed (fail-closed).',
        };
      }

      const resolveRes = secretPort.resolveEnv({
        names: targetSecretNames,
        namespace: 'plugin-deploy',
        environment: 'github',
        repoRoot: absRepo,
      });
      if (!resolveRes.ok) {
        return {
          ok: false,
          failClosed: true,
          mode: 'spi-resolve-env',
          contract: 'secret-provider@0.1',
          provider: resolveRes.provider,
          error: resolveRes.error?.message || 'Secret provider resolve-env failed (fail-closed).',
        };
      }
      if (dryRun) {
        return {
          ok: true,
          dryRun: true,
          mode: 'spi-resolve-env',
          contract: 'secret-provider@0.1',
          provider: resolveRes.provider,
          transport: resolveRes.transport,
          backend: resolveRes.result.backend,
          repoSlug: repoSlug || null,
          includeVendor: wantVendor,
          resolvedNames: resolveRes.result.resolvedNames || [],
          missingNames: resolveRes.result.missingNames || [],
        };
      }
      try {
        const applied = setupGithubDeploy({
          siteDir,
          mode: 'env',
          force,
          includeVendor,
          wait,
          dryRun: false,
          vaultFile,
          env: { ...env, ...(resolveRes.result.env || {}) },
        });
        return {
          ...applied,
          contract: 'secret-provider@0.1',
          provider: resolveRes.provider,
          backend: resolveRes.result.backend,
        };
      } catch (err) {
        return {
          ok: false,
          failClosed: true,
          contract: 'secret-provider@0.1',
          provider: resolveRes.provider,
          error: err.message,
          siteDir,
        };
      }
    }
  }

  try {
    return setupGithubDeploy({
      siteDir,
      mode,
      force,
      includeVendor,
      wait,
      dryRun,
      vaultFile,
      env,
    });
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      siteDir,
    };
  }
}
