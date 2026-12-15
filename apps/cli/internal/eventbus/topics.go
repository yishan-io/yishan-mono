package eventbus

// Frontend event topics. Names follow the event convention
// `<domain>.<subject>.<happening>` (docs/coding-guide.md, section 8); the
// desktop subscribes with the same strings (src/shared/contracts/daemonEvents.ts).
const (
	TopicGitChanged        = "git.changed"
	TopicLocalTaskChanged  = "localTask.changed"
	TopicAutomationChanged = "automation.changed"
	// TopicAgentRunChanged carries a runstate.Event: a top-level agent run
	// started, waits for the user, finished or failed.
	TopicAgentRunChanged = "agent.run.changed"
	TopicBrowserURLOpen  = "browser.url.open"
	// TopicSideQuestionChanged carries a sidequestion.Changed.
	TopicSideQuestionChanged = "sideQuestion.changed"
	// TopicSideQuestionProgress carries a sidequestion.Progress.
	TopicSideQuestionProgress = "sideQuestion.progress"
	// TopicPointsChanged carries a points.Changed.
	TopicPointsChanged = "points.changed"
	// TopicSandboxDomainsBlocked carries a sandbox.DomainsBlocked: an agent was
	// refused a domain.
	TopicSandboxDomainsBlocked = "sandbox.domains.blocked"
	// TopicSandboxWritesBlocked carries a sandbox.WritesBlocked: an agent was
	// refused writes.
	TopicSandboxWritesBlocked = "sandbox.writes.blocked"
	// TopicBrowserAgentRequest is sent only to the browser host connection
	// (browser.attachHost), not through the bus.
	TopicBrowserAgentRequest         = "browser.agent.request"
	TopicTerminalAgentChanged        = "terminal.agent.changed"
	TopicTerminalDetectedPortsChange = "terminal.detectedPorts.changed"
	TopicTerminalSessionChanged      = "terminal.session.changed"
	TopicWorkspaceCleanupFailed      = "workspace.cleanup.failed"
	TopicWorkspaceProcessesLeft      = "workspace.cleanup.processesLeft"
	TopicWorkspaceCreateStarted      = "workspace.create.started"
	TopicWorkspaceCreateProgress     = "workspace.create.progress"
	TopicWorkspaceCreateCompleted    = "workspace.create.completed"
	TopicWorkspaceCreateFailed       = "workspace.create.failed"
	TopicWorkspaceFilesChanged       = "workspace.files.changed"
	TopicWorkspacePullRequestUpdated = "workspace.pullRequest.updated"
	// TopicWorkspacePullRequestAutoFix reports that failed checks of an
	// agent's pull request went to that agent by themselves, or that Yishan
	// gave up and left them to the user.
	TopicWorkspacePullRequestAutoFix = "workspace.pullRequest.autoFix"
	// TopicWorkspaceGitHubStatusChanged reports that a workspace's pull
	// requests became unreadable (gh missing or logged out, rate limited,
	// offline) or readable again.
	TopicWorkspaceGitHubStatusChanged = "workspace.githubStatus.changed"
	TopicWorkspaceSnapshotChanged     = "workspace.snapshot.changed"
	TopicWorkspaceStateChanged        = "workspace.state.changed"
	// TopicAgentPiEvent is sent only to the connection that owns the pi
	// session, not through the bus.
	TopicAgentPiEvent = "agent.pi.event"

	// TopicSubscriptionUsageChanged carries a subscription's new usage
	// snapshot; a reading that changes only its times is not sent.
	TopicSubscriptionUsageChanged = "subscriptionUsage.snapshot.changed"
)
