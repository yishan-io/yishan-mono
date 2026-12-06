import type { NotificationEventType } from "../notifications/notificationTypes";
import type { AgentLoginEvent } from "./agentLogin";
import type { AgentSessionEventEnvelope } from "./agentSession";
import type { BrowserAgentRequest } from "./browserAgent";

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
  "notification.event": {
    id: string;
    title: string;
    body?: string;
    tone: "success" | "error";
    createdAt: string;
    agent?: string;
    workspaceId?: string;
    notificationEventType?: NotificationEventType;
    silent?: boolean;
    observerStatus?: {
      normalizedEventType: "start" | "wait_input" | "stop" | "unknown";
      sessionKey: string;
    };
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
    /** Present when the task run started as a Yishan agent session (agent chat tab). */
    taskRunSessionId?: string;
    taskRunTitle?: string;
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
    pullRequest?: {
      number: number;
      title?: string;
      url?: string;
      branch?: string;
      baseBranch?: string;
      githubState?: string;
      status?: string;
      reviewDecision?: string;
      isDraft?: boolean;
      complete?: boolean;
      updatedAt?: string;
      checks?: Array<{
        name: string;
        workflow?: string;
        state: string;
        description?: string;
        url?: string;
      }>;
      deployments?: Array<{
        id: number;
        environment?: string;
        state?: string;
        description?: string;
        environmentUrl?: string;
        createdAt?: string;
        updatedAt?: string;
        originalPayload?: string;
      }>;
    };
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

  /** A scheduled job or one of its runs changed, whoever changed it (the desktop, an agent, the scheduler). */
  "scheduledJob.changed": {
    jobId: string;
    change: "created" | "updated" | "deleted" | "run";
  };
  "localTask.changed": {
    taskId?: string;
    change?: "created" | "updated";
  };
  "terminal.detectedPorts.changed": {
    ports: TerminalDetectedPort[];
  };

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
