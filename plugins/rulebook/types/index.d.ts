export type RulebookTabId = "network" | "hubs" | "rules" | "workspaces";

export interface RulebookHubRow {
  readonly name: string;
  readonly org: string;
  readonly transport: string;
  readonly isDefault: boolean;
  readonly existsLocally: boolean;
  readonly commit: string | null;
  readonly packCount: number;
  readonly ruleCount: number;
  readonly policyCount: number;
  readonly extendsNames: readonly string[];
  readonly packNames: readonly string[];
}

export interface RulebookRuleRow {
  readonly id: string;
  readonly relPath: string;
  readonly originName: string;
  readonly org: string;
  readonly mode: string;
  readonly locked: boolean;
  readonly overrides: string | null;
  readonly estimatedTokens: number;
  readonly description: string;
}

export interface RulebookPolicyRow {
  readonly id: string;
  readonly policyId: string;
  readonly originName: string;
  readonly ruleCount: number;
  readonly locked: boolean;
  readonly description: string;
}

export interface RulebookWorkspaceRow {
  readonly id: string;
  readonly scope: "global" | "project";
  readonly name: string;
  readonly org: string;
  readonly path: string;
  readonly isActiveWorkspace: boolean;
  readonly effectiveRuleCount: number;
  readonly agentsMdEstimatedTokens: number;
  readonly agentsMdBytes: number;
  readonly maxBytesCap: number;
  readonly subscribedSummary: string;
  readonly harnesses: readonly string[];
}

export interface RulebookDeniedCommandPrefix {
  readonly pattern: readonly string[];
  readonly justification: string;
}

export interface RulebookPaneState {
  readonly tab: RulebookTabId;
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly filter: string;
  readonly error: string | null;
  readonly lastNotice: string | null;
  readonly hubCount: number;
  readonly packCount: number;
  readonly ruleCount: number;
  readonly lockedRuleCount: number;
  readonly policyCount: number;
  readonly workspaceCount: number;
  readonly harnessCount: number;
  readonly overallScore: number;
  readonly grade: string;
  readonly quickWinCount: number;
  readonly hubs: readonly RulebookHubRow[];
  readonly rules: readonly RulebookRuleRow[];
  readonly policies: readonly RulebookPolicyRow[];
  readonly workspaces: readonly RulebookWorkspaceRow[];
  readonly deniedCommandPrefixes: readonly RulebookDeniedCommandPrefix[];
}

declare module "claude-code" {
  interface PluginState {
    rulebook: {
      studio: RulebookPaneState;
    };
  }
}
