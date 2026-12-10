export interface DeployValidationResult {
  ok: boolean;
  needsConfiguration: boolean;
  needsUserAction: boolean;
  repoRoot: string;
  siteDir: string;
  pluginName?: string;
  workerName?: string | null;
  customDomain?: string | null;
  missingSecrets?: string[];
  errors: string[];
  warnings: string[];
  checks: Array<Record<string, unknown>>;
}

export function validateDeployConfig(opts?: {
  siteDir?: string;
  allowTemplate?: boolean;
  checkSecrets?: boolean;
  skipRulebook?: boolean;
}): DeployValidationResult;
