import type { AgentLoginEvent } from "./agentLogin";
import type { AgentSessionEventEnvelope } from "./agentSession";
import type { BrowserAgentRequest } from "./browserAgent";
import type { GitHubStatus, SubscriptionUsageSnapshot, WorkspacePullRequest } from "./generated";

/** What an agent run does now. */
export type AgentRunState = "started" | "waiting" | "finished" | "failed";

/** One port a terminal process listens on (`apps/cli/internal/terminal/types.go`). */
export type TerminalDetectedPort = {
  sessionId: string;
  workspaceId: string;
  pid: number;
  port: number;
  address: string;
  processName: string;
};

/** One lifecycle (setup / post) script problem, as the daemon reports it. */
export type WorkspaceLifecycleScriptWarning = {
  scriptKind: "setup" | "post";
  timedOut: boolean;
  message: string;
  command: string;
  stdoutExcerpt: string;
  stderrExcerpt: string;
  exitCode: number | null;
  signal: string | null;
  logFilePath: string | null;
};

/**
 * The events the daemon pushes on `events.frontendStream`, by topic, with
 * their payloads exactly as sent. The daemon owns the names and the shapes;
 * the renderer subscribes with `subscribeDaemonEvent` and does not check them.
 */
export type DaemonEvents = {
  /**
   * A top-level agent run changed state (`apps/cli/internal/agent/runstate`). Facts only: each client writes
   * its own text. `sessionId` is the tab the run is in (a ys chat's tab id is its session id).
   */
  "agent.run.changed": {
    agent: string;
    workspaceId: string;
    sessionId: string;
    paneId?: string;
    state: AgentRunState;
    occurredAt: string;
  };
  "git.changed": {
    workspaceId?: string;
    workspaceWorktreePath: string;
    /** True when the change is branch-relevant (HEAD or refs/heads). False for index/FETCH_HEAD/etc. */
    affectsBranch?: boolean;
    /** Current branch name, pushed by the daemon when affectsBranch is true. */
    currentBranch?: string;
  };

  /** An agent's request for a browser tab; sent only to the connection that attached as browser host. */
  "browser.agent.request": BrowserAgentRequest;
  "workspace.files.changed": {
    workspaceId?: string;
    workspaceWorktreePath: string;
    changedRelativePaths?: string[];
  };
  "workspace.create.started": {
    workspaceId: string;
    projectId: string;
    workspaceName: string;
    sourceBranch: string;
    branch: string;
    nodeId?: string;
  };
  "workspace.create.progress": {
    workspaceId: string;
    stepId: string;
    label: string;
    status: "pending" | "running" | "completed" | "failed" | "skipped" | "warning";
    message?: string;
    createdAt: string;
  };
  "workspace.create.completed": {
    workspaceId: string;
    worktreePath: string;
    /** Setup script problems; the daemon builds these in `hookResultToWarning`. */
    lifecycleScriptWarnings?: WorkspaceLifecycleScriptWarning[];
    taskRunStatus?: "started" | "failed";
    /** Present when the task run started as an agent session (agent chat tab). */
    taskRunSessionId?: string;
    taskRunTitle?: string;
    /** The agent of that session: the Yishan agent, or a Claude Code chat (mode B). */
    taskRunAgent?: "ys" | "claude";
  };
  "workspace.create.failed": {
    workspaceId: string;
    message: string;
  };

  /** The first failed cleanup of a closed workspace; retries are silent. */
  "workspace.cleanup.failed": {
    workspaceId: string;
    workspaceName: string;
    message: string;
    /** False when the worktree is gone and only its branch remains. */
    willRetry: boolean;
  };

  /** Processes of a closed workspace the daemon could not stop. */
  "workspace.cleanup.processesLeft": {
    workspaceId: string;
    workspaceName: string;
    errors: string[];
  };
  "workspace.pullRequest.updated": {
    workspaceId: string;
    workspaceWorktreePath: string;
    pullRequest?: WorkspacePullRequest;
  };

  /** Failed checks of an agent's pull request went to that agent by themselves, or the daemon left them to the user. */
  "workspace.pullRequest.autoFix": {
    workspaceId: string;
    pullRequest: WorkspacePullRequest;
    outcome: "submitted" | "queued" | "pasted" | "no-agent" | "gave-up";
  };

  /** A workspace's pull requests became unreadable (gh missing, logged out, rate limited) or readable; status absent then. */
  "workspace.githubStatus.changed": {
    workspaceId: string;
    status?: GitHubStatus | null;
  };
  "workspace.snapshot.changed": {
    resource: "project" | "workspace";
    change: "created" | "updated" | "deleted" | "closed";
    projectId?: string;
    workspaceId?: string;
  };
  "browser.url.open": {
    url: string;
    workspaceId: string;
    tabId: string;
    paneId: string;
  };
  "workspace.state.changed": {
    workspaceId: string;
    state: string;
    health?: string;
    removed: boolean;
  };
  "terminal.session.changed": {
    action: "created" | "destroyed";
    sessionId: string;
    workspaceId: string;
    tabId?: string;
    paneId?: string;
    title?: string;
    agentKind?: string;
    pid: number;
    status: string;
    startedAt?: string;
  };
  "terminal.agent.changed": {
    tabId: string;
    agent: string;
  };

  /** An automation or one of its runs changed, whoever changed it (the desktop, an agent, the hub). */
  "automation.changed": {
    automationId: string;
    change: "created" | "updated" | "deleted" | "run";
  };
  "localTask.changed": {
    taskId?: string;
    change?: "created" | "updated";
  };
  "terminal.detectedPorts.changed": {
    ports: TerminalDetectedPort[];
  };

  /** A side question of a chat was asked, answered or deleted. */
  "sideQuestion.changed": { sessionId: string; sideQuestionId: string };
  "points.changed": { sessionId: string };

  /** The whole text so far of a running question's answer; each event replaces the one before it. */
  "sideQuestion.progress": { sessionId: string; sideQuestionId: string; exchangeId: string; text: string };

  /** The network limits refused a domain to an agent chat or run. */
  "sandbox.domains.blocked": { sessionId: string };

  /** The write limits refused an agent chat or run a write. */
  "sandbox.writes.blocked": { sessionId: string };

  /** A subscription's usage snapshot changed: new windows, or the outcome of a check. */
  "subscriptionUsage.snapshot.changed": SubscriptionUsageSnapshot;

  /** One pi session event, sent only to the connection that owns the session. */
  "agent.pi.event": {
    sessionId: string;
    tabId: string;
    workspaceId: string;
    /** The pi process's own event; its shape is pi's protocol. */
    event: Record<string, unknown>;
  };

  /** One Yishan agent session event, sent only to the connection bound to the session. */
  "agent.session.event": AgentSessionEventEnvelope;

  /** One event of a subscription sign-in, sent only to the connection that started it. */
  "agent.login.event": {
    loginId: string;
    /** The provider signed in to; empty for an MCP server's sign-in. */
    provider: string;
    /** The MCP server signed in to, for an MCP server's sign-in. */
    mcpServer?: string;
    event: AgentLoginEvent;
  };
};

export type DaemonEventTopic = keyof DaemonEvents;
export type DaemonEventPayload<Topic extends DaemonEventTopic> = DaemonEvents[Topic];
