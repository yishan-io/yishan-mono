import type { NotificationEventType } from "../notifications/notificationPreferences";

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
  notificationEvent: {
    id: string;
    title: string;
    body?: string;
    tone: "success" | "error";
    createdAt: string;
    agent?: string;
    workspaceId?: string;
    workspaceName?: string;
    sessionId?: string;
    navigationPath?: string;
    notificationEventType?: NotificationEventType;
    silent?: boolean;
    showSystemNotification?: boolean;
    soundToPlay?: {
      soundId: "chime" | "ping" | "pop" | "zip" | "alert";
      volume: number;
    };
    observerStatus?: {
      normalizedEventType: "start" | "wait_input" | "stop" | "unknown";
      sessionKey: string;
    };
  };
  gitChanged: {
    workspaceId?: string;
    workspaceWorktreePath: string;
    /** True when the change is branch-relevant (HEAD or refs/heads). False for index/FETCH_HEAD/etc. */
    affectsBranch?: boolean;
    /** Current branch name, pushed by the daemon when affectsBranch is true. */
    currentBranch?: string;
  };
  workspaceFilesChanged: {
    workspaceId?: string;
    workspaceWorktreePath: string;
    changedRelativePaths?: string[];
  };
  workspaceCreateStarted: {
    workspaceId: string;
    organizationId: string;
    projectId: string;
    workspaceName: string;
    sourceBranch: string;
    branch: string;
    nodeId?: string;
  };
  workspaceCreateProgress: {
    workspaceId: string;
    stepId: string;
    label: string;
    status: "pending" | "running" | "completed" | "failed" | "skipped" | "warning";
    message?: string;
    createdAt: string;
  };
  workspaceCreateCompleted: {
    workspaceId: string;
    worktreePath: string;
    /** Setup script problems; the daemon builds these in `hookResultToWarning`. */
    lifecycleScriptWarnings?: WorkspaceLifecycleScriptWarning[];
    taskRunStatus?: "started" | "failed";
    /** Present when the task run started as a Pi session (agent chat tab). */
    taskRunSessionId?: string;
    taskRunTitle?: string;
  };
  workspaceCreateFailed: {
    workspaceId: string;
    message: string;
  };
  workspacePullRequestUpdated: {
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
  workspaceSnapshotChanged: {
    organizationId: string;
    resource: "project" | "workspace";
    change: "created" | "updated" | "deleted" | "closed";
    projectId?: string;
    workspaceId?: string;
  };
  openBrowserUrl: {
    url: string;
    workspaceId: string;
    tabId: string;
    paneId: string;
  };
  workspaceStateChanged: {
    workspaceId: string;
    state: string;
    health?: string;
    removed: boolean;
  };
  terminalSessionChanged: {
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
  terminalAgentChanged: {
    tabId: string;
    agent: string;
  };
  localTaskChanged: {
    taskId?: string;
    change?: "created" | "updated";
  };
  terminalDetectedPortsChanged: {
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
};

export type DaemonEventTopic = keyof DaemonEvents;
export type DaemonEventPayload<Topic extends DaemonEventTopic> = DaemonEvents[Topic];
