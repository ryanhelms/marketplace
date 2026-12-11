// Node 24 strict TypeScript EIP Channel Adapters wrapping git & gh CLI via execFileSync.
// Translates external GitHub Wiki, Issues, Labels, Milestones, Discussions (GraphQL),
// and Projects v2 into canonical Northstar core commands and envelopes.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeGraph } from '../core/dag.mts';
import {
  extractRoadmapIdFromBody,
  reconcileHumanPins,
  type ReconcileDiscussionInput,
  type ReconcileIssueInput,
} from '../core/eip-orchestration.mts';
import { RoadmapCoreFacade } from '../core/facade.mts';
import { resolveAutonomyPolicy, scanPayloadMap } from '../core/pipeline.mts';
import { parseRegistryMarkdown, parseTrajectoryNorthStars } from '../core/registry-codec.mts';
import { renderTrajectoryTemplate } from '../core/renderers.mts';
import {
  DEFAULT_AUTONOMY_MODE,
  DEFAULT_PROMOTE_TIERS,
  STANDARD_LABELS,
  STANDARD_WIKI_FILES,
  createEmptyRegistry,
  normalizeStep,
  type AutonomyMode,
  type MergeDelta,
  type NorthStarObjective,
  type RoadmapRegistry,
  type RoadmapRegistryInput,
  type StepTier,
} from '../core/types.mts';

interface ExecResult {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly status?: number | undefined;
}

function runExec(
  cmd: string,
  args: readonly string[],
  options: { readonly cwd?: string | undefined; readonly allowFail?: boolean | undefined } = {},
): ExecResult {
  try {
    const stdout = execFileSync(cmd, [...args], {
      cwd: options.cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim(), stderr: '' };
  } catch (err) {
    const e = err as { stdout?: unknown; stderr?: unknown; message?: string; status?: number };
    const stderr = String(e.stderr ?? e.message ?? '').trim();
    if (options.allowFail) {
      return {
        ok: false,
        stdout: String(e.stdout ?? '').trim(),
        stderr,
        status: e.status ?? 1,
      };
    }
    throw new Error(`${cmd} ${args.slice(0, 3).join(' ')} failed: ${stderr}`);
  }
}

export interface BinaryProbe {
  readonly available: boolean;
  readonly version: string | null;
}

function probeBinary(bin: string): BinaryProbe {
  try {
    const out = execFileSync(bin, ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 4000,
    })
      .trim()
      .split('\n')[0];
    return { available: true, version: out ?? null };
  } catch {
    return { available: false, version: null };
  }
}

export function detectEnvironment() {
  const git = probeBinary('git');
  const gh = probeBinary('gh');
  const claude = probeBinary('claude');
  const codex = probeBinary('codex');
  const agentBus = probeBinary('agent-bus');
  return {
    git,
    gh,
    claude,
    codex,
    agentBus,
    triAgentReady: claude.available && codex.available,
    hybridBusReady: agentBus.available,
  };
}

export interface DetectedRepoOk {
  readonly ok: true;
  readonly repo: string;
  readonly owner: string;
  readonly name: string;
  readonly url: string;
  readonly description: string;
  readonly hasWikiEnabled: boolean;
  readonly hasDiscussionsEnabled: boolean;
  readonly defaultBranch: string;
}

export interface DetectedRepoErr {
  readonly ok: false;
  readonly error: string;
}

export type DetectedRepo = DetectedRepoOk | DetectedRepoErr;

export function detectRepo(repoPath = process.cwd(), explicitRepo: string | null = null): DetectedRepo {
  const args = ['repo', 'view'];
  if (explicitRepo) args.push(explicitRepo);
  args.push('--json', 'nameWithOwner,url,hasWikiEnabled,hasDiscussionsEnabled,defaultBranchRef,description');
  const res = runExec('gh', args, { cwd: repoPath, allowFail: true });
  if (!res.ok) {
    return { ok: false, error: res.stderr || 'Unable to detect GitHub repository via gh CLI' };
  }
  const data = JSON.parse(res.stdout) as {
    nameWithOwner: string;
    url: string;
    description?: string;
    hasWikiEnabled?: boolean;
    hasDiscussionsEnabled?: boolean;
    defaultBranchRef?: { name?: string };
  };
  const parts = data.nameWithOwner.split('/');
  const owner = parts[0] ?? '';
  const name = parts[1] ?? '';
  return {
    ok: true,
    repo: data.nameWithOwner,
    owner,
    name,
    url: data.url,
    description: data.description ?? '',
    hasWikiEnabled: Boolean(data.hasWikiEnabled),
    hasDiscussionsEnabled: Boolean(data.hasDiscussionsEnabled),
    defaultBranch: data.defaultBranchRef?.name ?? 'main',
  };
}

export function defaultWikiCacheDir(repo: string): string {
  const slug = repo.replace(/[^A-Za-z0-9._-]/g, '__');
  return path.join(os.tmpdir(), `northstar-wiki-${slug}`);
}

/** EIP Channel Adapter for GitHub Wiki (.wiki.git). */
export class GitHubWikiChannelAdapter {
  cloneOrRefresh(repo: string, wikiDir = defaultWikiCacheDir(repo), options: { readonly hasWikiEnabled?: boolean | undefined } = {}) {
    const wikiUrl = `https://github.com/${repo}.wiki.git`;
    if (options.hasWikiEnabled === false) {
      return {
        ok: true as const,
        wikiInitialized: false as const,
        wikiStateReason: 'wiki-disabled' as const,
        wikiDir,
        wikiUrl,
        message: `GitHub Wiki is disabled on ${repo}. Enable it via "gh repo edit ${repo} --enable-wiki" and create the first page at https://github.com/${repo}/wiki.`,
      };
    }
    if (fs.existsSync(path.join(wikiDir, '.git'))) {
      const pull = runExec('git', ['pull', '--ff-only'], { cwd: wikiDir, allowFail: true });
      if (pull.ok) {
        return { ok: true as const, wikiInitialized: true as const, wikiStateReason: 'ready' as const, wikiDir, wikiUrl, message: null };
      }
      fs.rmSync(wikiDir, { recursive: true, force: true });
    }
    fs.mkdirSync(path.dirname(wikiDir), { recursive: true });
    const clone = runExec('git', ['clone', wikiUrl, wikiDir], { allowFail: true });
    if (!clone.ok) {
      const isNotFound = /repository not found|not found/i.test(clone.stderr);
      return {
        ok: true as const,
        wikiInitialized: false as const,
        wikiStateReason: isNotFound ? ('wiki-uninitialized' as const) : ('clone-error' as const),
        wikiDir,
        wikiUrl,
        message: isNotFound
          ? `GitHub Wiki for ${repo} is not initialized yet. Open https://github.com/${repo}/wiki and click "Create the first page" once, then re-run Northstar.`
          : `Failed to clone ${wikiUrl}: ${clone.stderr}`,
      };
    }
    return { ok: true as const, wikiInitialized: true as const, wikiStateReason: 'ready' as const, wikiDir, wikiUrl, message: null };
  }

  readPages(wikiDir: string): Partial<Record<keyof typeof STANDARD_WIKI_FILES, string>> {
    const pages: Partial<Record<keyof typeof STANDARD_WIKI_FILES, string>> = {};
    if (!fs.existsSync(wikiDir)) return pages;
    for (const [key, filename] of Object.entries(STANDARD_WIKI_FILES) as [keyof typeof STANDARD_WIKI_FILES, string][]) {
      const filePath = path.join(wikiDir, filename);
      if (fs.existsSync(filePath)) {
        pages[key] = fs.readFileSync(filePath, 'utf8');
      }
    }
    return pages;
  }

  writeAndPush(options: {
    readonly wikiDir: string;
    readonly files: Readonly<Record<string, string>>;
    readonly preserveTrajectory?: boolean | undefined;
    readonly commitMessage: string;
    readonly dryRun: boolean;
    readonly push: boolean;
  }) {
    const filtered: Record<string, string> = { ...options.files };
    if (options.preserveTrajectory !== false && fs.existsSync(path.join(options.wikiDir, STANDARD_WIKI_FILES.trajectory))) {
      delete filtered[STANDARD_WIKI_FILES.trajectory];
    }
    const scan = scanPayloadMap(filtered);
    if (!scan.ok) {
      return { ok: false as const, error: 'Secret or personal-path leak detected; aborting wiki write', findings: scan.findings };
    }
    if (options.dryRun) {
      return { ok: true as const, dryRun: true, plannedFiles: Object.keys(filtered), pushed: false };
    }
    for (const [name, content] of Object.entries(filtered)) {
      fs.writeFileSync(path.join(options.wikiDir, name), content, 'utf8');
    }
    runExec('git', ['add', '--', ...Object.keys(filtered)], { cwd: options.wikiDir });
    const diffStatus = runExec('git', ['status', '--porcelain'], { cwd: options.wikiDir });
    if (!diffStatus.stdout) {
      return { ok: true as const, changed: false, pushed: false, files: Object.keys(filtered) };
    }
    runExec('git', ['commit', '-m', options.commitMessage], { cwd: options.wikiDir });
    let pushed = false;
    if (options.push) {
      runExec('git', ['push'], { cwd: options.wikiDir });
      pushed = true;
    }
    const commitSha = runExec('git', ['rev-parse', '--short', 'HEAD'], { cwd: options.wikiDir }).stdout;
    return { ok: true as const, changed: true, pushed, commitSha, files: Object.keys(filtered) };
  }
}

interface DiscussionNode {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly body: string;
  readonly updatedAt: string;
  readonly category: { readonly id: string; readonly name: string; readonly slug: string } | null;
  readonly reactions: Record<string, number>;
  readonly recentComments: readonly { readonly author?: { readonly login?: string } | null; readonly body: string; readonly createdAt: string }[];
}

function fetchDiscussionsGraphql(owner: string, name: string) {
  const query = `query($owner:String!,$name:String!){
    repository(owner:$owner,name:$name){
      discussionCategories(first:20){nodes{id name slug}}
      discussions(first:40,orderBy:{field:UPDATED_AT,direction:DESC}){
        nodes{
          id number title url body updatedAt
          category{id name slug}
          reactionGroups{content reactors{totalCount}}
          comments(last:5){nodes{author{login} body createdAt}}
        }
      }
    }
  }`;
  const res = runExec('gh', ['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`], {
    allowFail: true,
  });
  if (!res.ok) return { ok: false, categories: [] as { id: string; name: string; slug: string }[], discussions: [] as DiscussionNode[], error: res.stderr };
  const parsed = JSON.parse(res.stdout) as {
    data?: {
      repository?: {
        discussionCategories?: { nodes?: { id: string; name: string; slug: string }[] };
        discussions?: {
          nodes?: Array<{
            id: string;
            number: number;
            title: string;
            url: string;
            body: string;
            updatedAt: string;
            category: { id: string; name: string; slug: string } | null;
            reactionGroups?: Array<{ content: string; reactors?: { totalCount?: number } }>;
            comments?: { nodes?: Array<{ author?: { login?: string } | null; body: string; createdAt: string }> };
          }>;
        };
      };
    };
  };
  const repoNode = parsed.data?.repository;
  const categories = repoNode?.discussionCategories?.nodes ?? [];
  const discussions: DiscussionNode[] = (repoNode?.discussions?.nodes ?? []).map((d) => {
    const reactions: Record<string, number> = {};
    for (const rg of d.reactionGroups ?? []) {
      reactions[rg.content] = rg.reactors?.totalCount ?? 0;
    }
    return {
      id: d.id,
      number: d.number,
      title: d.title,
      url: d.url,
      body: d.body,
      updatedAt: d.updatedAt,
      category: d.category,
      reactions,
      recentComments: d.comments?.nodes ?? [],
    };
  });
  return { ok: true, categories, discussions };
}

function findDiscussionCategory(categories: readonly { id: string; name: string; slug: string }[]) {
  const preferred = ['roadmap', 'ideas', 'brainstorm', 'rfc', 'general'];
  for (const slug of preferred) {
    const match = categories.find((c) => c.slug.toLowerCase().includes(slug) || c.name.toLowerCase().includes(slug));
    if (match) return match;
  }
  return categories[0] ?? null;
}

function createDiscussionGraphql(args: { repoId: string; categoryId: string; title: string; body: string }) {
  const mutation = `mutation($repoId:ID!,$catId:ID!,$title:String!,$body:String!){
    createDiscussion(input:{repositoryId:$repoId,categoryId:$catId,title:$title,body:$body}){
      discussion{number url}
    }
  }`;
  const res = runExec(
    'gh',
    ['api', 'graphql', '-f', `query=${mutation}`, '-f', `repoId=${args.repoId}`, '-f', `catId=${args.categoryId}`, '-f', `title=${args.title}`, '-f', `body=${args.body}`],
    { allowFail: true },
  );
  if (!res.ok) return { ok: false as const, error: res.stderr };
  const parsed = JSON.parse(res.stdout) as { data?: { createDiscussion?: { discussion?: { number: number; url: string } } } };
  return { ok: true as const, discussion: parsed.data?.createDiscussion?.discussion ?? null };
}

export function bootstrapLabels({ repo, dryRun = false }: { readonly repo: string; readonly dryRun?: boolean | undefined }) {
  const actions: Array<{ action: string; name: string; color?: string; error?: string }> = [];
  for (const label of STANDARD_LABELS) {
    if (dryRun) {
      actions.push({ action: 'would-create-label', name: label.name, color: label.color });
      continue;
    }
    const res = runExec(
      'gh',
      ['label', 'create', label.name, '--repo', repo, '--color', label.color, '--description', label.description, '--force'],
      { allowFail: true },
    );
    actions.push(
      res.ok ? { action: 'ensured-label', name: label.name } : { action: 'label-error', name: label.name, error: res.stderr },
    );
  }
  return { ok: actions.every((a) => a.action !== 'label-error'), actions };
}

/** GoF Runtime Facade wrapping RoadmapCoreFacade + GitHub Channel Adapters. */
export class NorthstarRuntimeFacade {
  readonly core: RoadmapCoreFacade;
  readonly wikiAdapter: GitHubWikiChannelAdapter;

  constructor(options: { readonly webhookSecret?: string | undefined } = {}) {
    this.core = new RoadmapCoreFacade(options);
    this.wikiAdapter = new GitHubWikiChannelAdapter();
  }

  harvest(options: { readonly repoPath?: string | undefined; readonly repo?: string | null | undefined; readonly commitLimit?: number | undefined } = {}) {
    const repoPath = options.repoPath ?? process.cwd();
    const info = detectRepo(repoPath, options.repo ?? null);
    if (!info.ok) return info;

    const wikiDir = defaultWikiCacheDir(info.repo);
    const wikiState = this.wikiAdapter.cloneOrRefresh(info.repo, wikiDir);
    const wikiPages = wikiState.wikiInitialized ? this.wikiAdapter.readPages(wikiDir) : {};

    let registry: RoadmapRegistry = createEmptyRegistry(info.repo);
    let registryParseError: string | null = null;
    if (wikiPages.registry) {
      try {
        registry = parseRegistryMarkdown(wikiPages.registry);
      } catch (e) {
        registryParseError = e instanceof Error ? e.message : String(e);
      }
    }
    if (wikiPages.trajectory) {
      const parsedNs = parseTrajectoryNorthStars(wikiPages.trajectory);
      if (parsedNs.length > 0) registry.north_stars = parsedNs;
    }

    const headSha = runExec('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoPath, allowFail: true }).stdout || null;
    const commitLimit = options.commitLimit ?? 40;
    const sinceRange = registry.last_analyzed_sha ? `${registry.last_analyzed_sha}..HEAD` : null;
    let commitsRes = runExec('git', sinceRange ? ['log', '--oneline', `-${commitLimit}`, sinceRange] : ['log', '--oneline', `-${commitLimit}`], {
      cwd: repoPath,
      allowFail: true,
    });
    if (!commitsRes.ok && sinceRange) {
      commitsRes = runExec('git', ['log', '--oneline', `-${commitLimit}`], { cwd: repoPath, allowFail: true });
    }
    const commits = commitsRes.ok && commitsRes.stdout ? commitsRes.stdout.split('\n').filter(Boolean) : [];

    const prsRes = runExec(
      'gh',
      ['pr', 'list', '--repo', info.repo, '--state', 'all', '--limit', '40', '--json', 'number,title,state,mergedAt,labels,url'],
      { cwd: repoPath, allowFail: true },
    );
    const prs = prsRes.ok && prsRes.stdout ? (JSON.parse(prsRes.stdout) as unknown[]) : [];

    const releasesRes = runExec(
      'gh',
      ['release', 'list', '--repo', info.repo, '--limit', '10', '--json', 'tagName,name,publishedAt,isLatest'],
      { cwd: repoPath, allowFail: true },
    );
    const releases = releasesRes.ok && releasesRes.stdout ? (JSON.parse(releasesRes.stdout) as unknown[]) : [];

    const issuesRes = runExec(
      'gh',
      ['issue', 'list', '--repo', info.repo, '--state', 'all', '--limit', '100', '--json', 'number,title,state,labels,milestone,body,url,updatedAt'],
      { cwd: repoPath, allowFail: true },
    );
    const issues = issuesRes.ok && issuesRes.stdout ? (JSON.parse(issuesRes.stdout) as (ReconcileIssueInput & { title?: string; url?: string })[]) : [];

    const milestonesRes = runExec('gh', ['api', `repos/${info.repo}/milestones?state=all`], { allowFail: true });
    const milestones = milestonesRes.ok && milestonesRes.stdout ? (JSON.parse(milestonesRes.stdout) as Record<string, unknown>[]) : [];

    const discussionsData = info.hasDiscussionsEnabled
      ? fetchDiscussionsGraphql(info.owner, info.name)
      : { ok: true, categories: [], discussions: [] as DiscussionNode[] };

    const projectsRes = runExec('gh', ['project', 'list', '--owner', info.owner, '--format', 'json'], { allowFail: true });
    let projects: Array<{ number: number; title: string; url: string }> = [];
    if (projectsRes.ok && projectsRes.stdout) {
      try {
        const parsed = JSON.parse(projectsRes.stdout) as { projects?: Array<{ number: number; title: string; url: string }> };
        projects = parsed.projects ?? [];
      } catch {
        projects = [];
      }
    }

    const reconciled = reconcileHumanPins(
      registry,
      issues,
      discussionsData.discussions as readonly ReconcileDiscussionInput[],
      this.core.bus,
    );
    const analysis = analyzeGraph(reconciled.registry);

    const keyDocs: Record<string, string> = {};
    for (const rel of ['README.md', 'AGENTS.md', 'CHANGELOG.md']) {
      const p = path.join(repoPath, rel);
      if (fs.existsSync(p)) keyDocs[rel] = fs.readFileSync(p, 'utf8').slice(0, 6000);
    }

    return {
      ok: true as const,
      repo: info,
      headSha,
      wiki: {
        initialized: wikiState.wikiInitialized,
        wikiDir,
        hasTrajectory: Boolean(wikiPages.trajectory),
        hasRegistry: Boolean(wikiPages.registry),
        trajectory: wikiPages.trajectory ?? null,
        registryParseError,
        message: wikiState.message,
      },
      registry: reconciled.registry,
      analysis,
      humanPinEvents: reconciled.pinEvents,
      git: { commits },
      github: {
        prs,
        releases,
        issuesCount: issues.length,
        roadmapIssues: issues.filter(
          (i) => (i.labels ?? []).some((l) => (typeof l === 'string' ? l : l.name) === 'roadmap:step') || Boolean(extractRoadmapIdFromBody(i.body ?? '')),
        ),
        milestones: Array.isArray(milestones)
          ? milestones.map((m) => ({
              number: m.number,
              title: m.title,
              state: m.state,
              open_issues: m.open_issues,
              closed_issues: m.closed_issues,
            }))
          : [],
        discussionsEnabled: info.hasDiscussionsEnabled,
        discussionCategories: discussionsData.categories,
        discussions: discussionsData.discussions,
        projects,
      },
      keyDocs,
    };
  }

  initRepository(options: {
    readonly repoPath?: string | undefined;
    readonly repo?: string | null | undefined;
    readonly vision?: string | undefined;
    readonly northStars?: readonly NorthStarObjective[] | undefined;
    readonly nonGoals?: readonly string[] | undefined;
    readonly dryRun?: boolean | undefined;
    readonly pushWiki?: boolean | undefined;
  } = {}) {
    const repoPath = options.repoPath ?? process.cwd();
    const info = detectRepo(repoPath, options.repo ?? null);
    if (!info.ok) return info;

    const labelsResult = bootstrapLabels({ repo: info.repo, dryRun: Boolean(options.dryRun) });
    const wikiDir = defaultWikiCacheDir(info.repo);
    const wikiState = this.wikiAdapter.cloneOrRefresh(info.repo, wikiDir);
    const existingPages = wikiState.wikiInitialized ? this.wikiAdapter.readPages(wikiDir) : {};

    const registry = existingPages.registry ? parseRegistryMarkdown(existingPages.registry) : createEmptyRegistry(info.repo);
    const trajectoryContent =
      existingPages.trajectory ??
      renderTrajectoryTemplate({
        repo: info.repo,
        vision: options.vision || info.description || '',
        northStars: options.northStars,
        nonGoals: options.nonGoals,
      });

    const parsedNs = parseTrajectoryNorthStars(trajectoryContent);
    if (parsedNs.length > 0 && registry.north_stars.length === 0) {
      registry.north_stars = parsedNs;
    }

    const rendered = this.core.renderWikiBundle(registry, {
      existingSidebar: existingPages.sidebar,
      existingLog: existingPages.log,
      transport: 'northstar init',
      notes: 'Initialized canonical Northstar GitHub Wiki structure and standard label taxonomy.',
    });
    const filesToWrite: Record<string, string> = {
      ...rendered.files,
      [STANDARD_WIKI_FILES.trajectory]: trajectoryContent,
    };

    const scan = scanPayloadMap(filesToWrite);
    if (!scan.ok) {
      return { ok: false as const, error: 'Public hygiene check failed before wiki write', findings: scan.findings };
    }

    if (!wikiState.wikiInitialized) {
      const stageDir = path.join(os.tmpdir(), `northstar-stage-${info.name}`);
      fs.mkdirSync(stageDir, { recursive: true });
      for (const [name, content] of Object.entries(filesToWrite)) {
        fs.writeFileSync(path.join(stageDir, name), content, 'utf8');
      }
      return {
        ok: true as const,
        repo: info.repo,
        labels: labelsResult,
        wikiInitialized: false as const,
        stagedDir: stageDir,
        files: Object.keys(filesToWrite),
        nextStep: wikiState.message,
      };
    }

    const wikiPublish = this.wikiAdapter.writeAndPush({
      wikiDir,
      files: filesToWrite,
      preserveTrajectory: Boolean(existingPages.trajectory),
      commitMessage: 'northstar: initialize canonical trajectory and roadmap wiki layout',
      dryRun: Boolean(options.dryRun),
      push: options.pushWiki !== false,
    });

    return {
      ok: labelsResult.ok && wikiPublish.ok,
      repo: info.repo,
      labels: labelsResult,
      wikiInitialized: true as const,
      wiki: wikiPublish,
    };
  }

  syncAllSurfaces(options: {
    readonly repoPath?: string | undefined;
    readonly repo?: string | null | undefined;
    readonly registry: RoadmapRegistry | RoadmapRegistryInput;
    readonly autonomyMode?: AutonomyMode | undefined;
    readonly promoteTiers?: readonly StepTier[] | undefined;
    readonly useDiscussions?: boolean | undefined;
    readonly projectNumber?: string | null | undefined;
    readonly delta?: Partial<MergeDelta> | undefined;
    readonly driftNotes?: readonly string[] | undefined;
    readonly trajectoryProposals?: readonly string[] | undefined;
    readonly questions?: readonly string[] | undefined;
    readonly transport?: string | undefined;
    readonly focus?: string | undefined;
    readonly notes?: string | undefined;
    readonly dryRun?: boolean | undefined;
  }) {
    const autonomyMode = options.autonomyMode ?? DEFAULT_AUTONOMY_MODE;
    const policy = resolveAutonomyPolicy(autonomyMode);
    const effectiveDryRun = Boolean(options.dryRun) || !policy.allowsWikiPush;

    const val = this.core.validate(options.registry);
    if (!val.ok) {
      return { ...val, ok: false as const, error: 'Registry failed validation or hygiene check; aborting sync' };
    }

    const info = detectRepo(options.repoPath ?? process.cwd(), options.repo ?? options.registry.repo ?? null);
    if (!info.ok) return info;

    const registry: RoadmapRegistry = {
      ...createEmptyRegistry(info.repo),
      ...options.registry,
      repo: info.repo,
      autonomy_mode: autonomyMode,
      last_run_at: new Date().toISOString(),
      north_stars: [...(options.registry.north_stars ?? [])],
      steps: (options.registry.steps ?? []).map((s) => normalizeStep(s)),
    };

    const wikiDir = defaultWikiCacheDir(info.repo);
    const wikiState = this.wikiAdapter.cloneOrRefresh(info.repo, wikiDir);
    const existingWiki = wikiState.wikiInitialized ? this.wikiAdapter.readPages(wikiDir) : {};

    const existingIssuesRes = runExec(
      'gh',
      ['issue', 'list', '--repo', info.repo, '--state', 'all', '--limit', '150', '--json', 'number,body'],
      { allowFail: true },
    );
    const existingIssues = existingIssuesRes.ok && existingIssuesRes.stdout ? (JSON.parse(existingIssuesRes.stdout) as Array<{ number: number; body?: string }>) : [];
    const existingIssueByStep = new Map<string, number>();
    for (const iss of existingIssues) {
      const rid = extractRoadmapIdFromBody(iss.body ?? '');
      if (rid) existingIssueByStep.set(rid, iss.number);
    }

    const discData =
      options.useDiscussions !== false && info.hasDiscussionsEnabled
        ? fetchDiscussionsGraphql(info.owner, info.name)
        : { ok: true, categories: [] as { id: string; name: string; slug: string }[], discussions: [] as DiscussionNode[] };
    const existingDiscussionByStep = new Set<string>();
    for (const d of discData.discussions) {
      const rid = extractRoadmapIdFromBody(d.body);
      if (rid) {
        existingDiscussionByStep.add(rid);
        const step = registry.steps.find((s) => s.id === rid);
        if (step) step.github.discussion = d.number;
      }
    }

    // EIP Content-Based Router emits declarative SyncCommand[]
    const commands = this.core.planSyncCommands({
      registry,
      autonomyMode,
      promoteTiers: options.promoteTiers ?? DEFAULT_PROMOTE_TIERS,
      useDiscussions: options.useDiscussions !== false,
      discussionsEnabled: info.hasDiscussionsEnabled,
      projectNumber: options.projectNumber ?? null,
      existingIssueByStep,
      existingDiscussionByStep,
    });

    const labelResult = bootstrapLabels({ repo: info.repo, dryRun: effectiveDryRun });
    const milestonesRes = runExec('gh', ['api', `repos/${info.repo}/milestones?state=all`], { allowFail: true });
    const existingMilestones = milestonesRes.ok && milestonesRes.stdout ? (JSON.parse(milestonesRes.stdout) as Array<{ title: string }>) : [];

    const issueActions: Record<string, unknown>[] = [];
    const discussionActions: Record<string, unknown>[] = [];
    const projectActions: Record<string, unknown>[] = [];

    const category = findDiscussionCategory(discData.categories);
    const repoId =
      options.useDiscussions !== false && info.hasDiscussionsEnabled
        ? runExec('gh', ['api', `repos/${info.repo}`, '-q', '.node_id'], { allowFail: true }).stdout || null
        : null;

    for (const cmd of commands) {
      if (cmd.kind === 'EnsureMilestone') {
        if (!effectiveDryRun && !existingMilestones.some((m) => m.title === cmd.title)) {
          const res = runExec('gh', ['api', `repos/${info.repo}/milestones`, '-f', `title=${cmd.title}`], { allowFail: true });
          if (res.ok) existingMilestones.push({ title: cmd.title });
        }
      } else if (cmd.kind === 'UpsertIssue') {
        const bodyScan = scanPayloadMap({ [`issue:${cmd.stepId}`]: cmd.body });
        if (!bodyScan.ok) {
          return { ok: false as const, error: `Secret/path leak in issue body for ${cmd.stepId}`, findings: bodyScan.findings };
        }
        const step = registry.steps.find((s) => s.id === cmd.stepId);
        if (cmd.issueNumber !== null) {
          if (effectiveDryRun) {
            issueActions.push({ action: 'would-update-issue', id: cmd.stepId, issue: cmd.issueNumber });
          } else {
            const editArgs = ['issue', 'edit', String(cmd.issueNumber), '--repo', info.repo, '--title', cmd.title, '--body', cmd.body];
            for (const l of cmd.labels) editArgs.push('--add-label', l);
            if (cmd.milestone) editArgs.push('--milestone', cmd.milestone);
            const res = runExec('gh', editArgs, { allowFail: true });
            if (cmd.closeAsCompleted) {
              runExec('gh', ['issue', 'close', String(cmd.issueNumber), '--repo', info.repo, '--reason', 'completed'], { allowFail: true });
            }
            if (step) step.github.issue = cmd.issueNumber;
            issueActions.push({ action: res.ok ? 'updated-issue' : 'issue-edit-error', id: cmd.stepId, issue: cmd.issueNumber });
          }
        } else if (cmd.requiresApproval || effectiveDryRun) {
          issueActions.push({ action: 'preview-new-issue', id: cmd.stepId, title: cmd.title, labels: cmd.labels });
        } else {
          const createArgs = ['issue', 'create', '--repo', info.repo, '--title', cmd.title, '--body', cmd.body];
          for (const l of cmd.labels) createArgs.push('--label', l);
          if (cmd.milestone) createArgs.push('--milestone', cmd.milestone);
          const created = runExec('gh', createArgs, { allowFail: true });
          const numMatch = /\/issues\/(\d+)$/.exec(created.stdout);
          if (created.ok && numMatch && numMatch[1]) {
            const num = Number.parseInt(numMatch[1], 10);
            if (step) step.github.issue = num;
            if (cmd.closeAsCompleted) {
              runExec('gh', ['issue', 'close', String(num), '--repo', info.repo, '--reason', 'completed'], { allowFail: true });
            }
            issueActions.push({ action: 'created-issue', id: cmd.stepId, issue: num, url: created.stdout, closed: cmd.closeAsCompleted });
          } else {
            issueActions.push({ action: 'issue-create-error', id: cmd.stepId, error: created.stderr || created.stdout });
          }
        }
      } else if (cmd.kind === 'CreateDiscussion') {
        if (effectiveDryRun || !repoId || !category) {
          discussionActions.push({ action: 'would-create-discussion', id: cmd.stepId, title: cmd.title });
        } else {
          const created = createDiscussionGraphql({ repoId, categoryId: category.id, title: cmd.title, body: cmd.body });
          if (created.ok && created.discussion) {
            const step = registry.steps.find((s) => s.id === cmd.stepId);
            if (step) step.github.discussion = created.discussion.number;
            discussionActions.push({ action: 'created-discussion', id: cmd.stepId, discussion: created.discussion.number, url: created.discussion.url });
          } else {
            discussionActions.push({ action: 'discussion-error', id: cmd.stepId, error: created.error });
          }
        }
      } else if (cmd.kind === 'SyncProjectItem') {
        const issueUrl = `https://github.com/${info.repo}/issues/${cmd.issueNumber}`;
        if (effectiveDryRun) {
          projectActions.push({ action: 'would-sync-project-item', id: cmd.stepId, project: cmd.projectNumber, issueUrl });
        } else {
          const addRes = runExec('gh', ['project', 'item-add', cmd.projectNumber, '--owner', info.owner, '--url', issueUrl, '--format', 'json'], { allowFail: true });
          if (addRes.ok && addRes.stdout) {
            try {
              const parsed = JSON.parse(addRes.stdout) as { id?: string };
              const step = registry.steps.find((s) => s.id === cmd.stepId);
              if (step && parsed.id) step.github.project_item_id = parsed.id;
            } catch {
              // ignore
            }
          }
          projectActions.push({ action: addRes.ok ? 'synced-project-item' : 'project-sync-error', id: cmd.stepId, project: cmd.projectNumber });
        }
      }
    }

    const rendered = this.core.renderWikiBundle(registry, {
      existingSidebar: existingWiki.sidebar,
      existingLog: existingWiki.log,
      delta: options.delta,
      driftNotes: options.driftNotes,
      trajectoryProposals: options.trajectoryProposals,
      questions: options.questions,
      transport: options.transport,
      focus: options.focus,
      notes: options.notes,
    });

    let wikiResult;
    if (!wikiState.wikiInitialized) {
      const stageDir = path.join(os.tmpdir(), `northstar-stage-${info.name}`);
      fs.mkdirSync(stageDir, { recursive: true });
      for (const [name, content] of Object.entries(rendered.files)) {
        fs.writeFileSync(path.join(stageDir, name), content, 'utf8');
      }
      wikiResult = { ok: true as const, wikiInitialized: false as const, stagedDir: stageDir, message: wikiState.message };
    } else {
      wikiResult = this.wikiAdapter.writeAndPush({
        wikiDir,
        files: rendered.files,
        preserveTrajectory: true,
        commitMessage: `northstar: evolve roadmap @ ${registry.last_analyzed_sha ?? 'HEAD'}`,
        dryRun: effectiveDryRun,
        push: !effectiveDryRun,
      });
    }

    this.core.bus.emit('sync:completed', { repo: info.repo, autonomyMode, ok: labelResult.ok && wikiResult.ok });

    return {
      ok: labelResult.ok && wikiResult.ok,
      repo: info.repo,
      autonomyMode,
      dryRun: effectiveDryRun,
      plannedCommandCount: commands.length,
      validation: rendered.validation,
      scorecard: rendered.analysis.scorecard,
      wiki: wikiResult,
      labels: labelResult,
      issues: issueActions,
      discussions: discussionActions,
      projects: projectActions,
    };
  }
}
