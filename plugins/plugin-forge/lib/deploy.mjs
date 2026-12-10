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
import { validateDeployConfig } from '../templates/site/scripts/validate-deploy-config.mjs';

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
  allowTemplate = false,
  checkSecrets = false,
  skipRulebook = false,
}) {
  const siteDir = resolveSiteDir(repoDir);
  if (!siteDir) {
    return {
      ok: false,
      needsConfiguration: true,
      needsUserAction: true,
      error: `No plugin website found in ${path.resolve(repoDir)} (expected site/ or standalone deploy.config.json).`,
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

export function setupRepoGithub({
  repoDir,
  mode = 'auto',
  force = false,
  includeVendor,
  wait = true,
  dryRun = false,
  vaultFile,
  env = process.env,
}) {
  const siteDir = resolveSiteDir(repoDir);
  if (!siteDir) {
    return {
      ok: false,
      error: `No plugin website found in ${path.resolve(repoDir)} (expected site/ or standalone deploy.config.json). Run forge_add_site first.`,
    };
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
