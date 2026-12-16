package service

// Wire types for the agentSession.* namespace: the Yishan agent's session
// protocol. The specification is .my-context/architecture/
// ys-agent-session-protocol.md; the desktop mirror is
// renderer/domains/agent/daemon/daemonAgentSessionTypes.ts. Change all three
// together.

// AgentSessionProtocol is the protocol version this daemon speaks.
const AgentSessionProtocol = 1

// AgentSessionMinProtocol is the oldest client protocol this daemon accepts.
const AgentSessionMinProtocol = 1

// AgentSessionEventTopic is the frontend event topic of session events.
const AgentSessionEventTopic = "agent.session.event"

// AgentSessionErrorReason is the machine-readable reason in an RPC error's
// data. Clients branch on it instead of parsing the message.
type AgentSessionErrorReason string

const (
	ReasonSessionNotFound       AgentSessionErrorReason = "SESSION_NOT_FOUND"
	ReasonSessionExists         AgentSessionErrorReason = "SESSION_EXISTS"
	ReasonSessionStopping       AgentSessionErrorReason = "SESSION_STOPPING"
	ReasonInvalidParams         AgentSessionErrorReason = "INVALID_PARAMS"
	ReasonProtocolMismatch      AgentSessionErrorReason = "PROTOCOL_MISMATCH"
	ReasonNothingToCompact      AgentSessionErrorReason = "NOTHING_TO_COMPACT"
	ReasonModelNotFound         AgentSessionErrorReason = "MODEL_NOT_FOUND"
	ReasonProviderNotConfigured AgentSessionErrorReason = "PROVIDER_NOT_CONFIGURED"
	ReasonUIRequestExpired      AgentSessionErrorReason = "UI_REQUEST_EXPIRED"
	ReasonAbortTimeout          AgentSessionErrorReason = "ABORT_TIMEOUT"
	ReasonHostFailure           AgentSessionErrorReason = "HOST_FAILURE"
	ReasonWorkspaceClosing      AgentSessionErrorReason = "WORKSPACE_CLOSING"
	ReasonSubagentNotFound      AgentSessionErrorReason = "SUBAGENT_NOT_FOUND"
	// ReasonUnsupported: the session's agent has no such call (a Claude Code
	// session has no subagents, roles, compaction, ...).
	ReasonUnsupported AgentSessionErrorReason = "UNSUPPORTED"
	// ReasonAgentUnavailable: the agent cannot start, such as Claude Code not
	// installed.
	ReasonAgentUnavailable AgentSessionErrorReason = "AGENT_UNAVAILABLE"
)

// AgentSessionErrorData is the data object of an agentSession.* RPC error.
type AgentSessionErrorData struct {
	Reason AgentSessionErrorReason `json:"reason"`
}

// ---- shared values ----

type ModelRef struct {
	Provider string `json:"provider"`
	ID       string `json:"id"`
}

type ModelInfo struct {
	Provider        string `json:"provider"`
	ID              string `json:"id"`
	Name            string `json:"name"`
	ContextWindow   int    `json:"contextWindow,omitempty"`
	MaxOutputTokens int    `json:"maxOutputTokens,omitempty"`
	Reasoning       bool   `json:"reasoning"`
	SupportsImages  bool   `json:"supportsImages"`
	// Custom says a custom endpoint serves the model; ProviderName is then
	// the endpoint's name.
	Custom       bool   `json:"custom,omitempty"`
	ProviderName string `json:"providerName,omitempty"`
	// ThinkingLevels are the levels the model takes, in order: a Claude
	// Code model's effort levels, or the canonical levels a ys model
	// supports.
	ThinkingLevels []string `json:"thinkingLevels,omitempty"`
	// ThinkingLevelLabels names a ys model's level by its provider value
	// where that differs from the canonical name; levels sharing a value
	// send the same thing to the provider.
	ThinkingLevelLabels map[string]string `json:"thinkingLevelLabels,omitempty"`
	Description         string            `json:"description,omitempty"`
}

type PromptImage struct {
	Data     string `json:"data"`
	MimeType string `json:"mimeType"`
}

type PromptQueue struct {
	Steering []string `json:"steering"`
	FollowUp []string `json:"followUp"`
}

// SessionSnapshot is a session's current state. ParentSessionID, RunID and
// Role are set for child (subagent) sessions.
type SessionSnapshot struct {
	Protocol  int    `json:"protocol"`
	SessionID string `json:"sessionId"`
	// Agent is "ys" or "claude".
	Agent            string      `json:"agent"`
	ParentSessionID  string      `json:"parentSessionId,omitempty"`
	RunID            string      `json:"runId,omitempty"`
	Role             string      `json:"role,omitempty"`
	Seq              uint64      `json:"seq"`
	CWD              string      `json:"cwd"`
	Name             string      `json:"name,omitempty"`
	SessionFile      string      `json:"sessionFile,omitempty"`
	Model            *ModelInfo  `json:"model,omitempty"`
	ThinkingLevel    string      `json:"thinkingLevel"`
	IsStreaming      bool        `json:"isStreaming"`
	Queue            PromptQueue `json:"queue"`
	PendingUIRequest *UIRequest  `json:"pendingUiRequest,omitempty"`
	// PermissionMode is a Claude Code session's permission mode.
	PermissionMode string `json:"permissionMode,omitempty"`
	// Models are the models a Claude Code session can switch to; a ys
	// session's come from listModels.
	Models []ModelInfo `json:"models,omitempty"`
	// Unsupported names the methods the session's agent does not
	// serve, so clients hide their controls.
	Unsupported []string `json:"unsupported,omitempty"`
	// Commands are the slash commands a Claude Code session offers, sent as
	// "/<name> <args>"; a ys session's come from its skills.
	Commands []SessionCommand `json:"commands,omitempty"`
	// Subagents are the subagents a Claude Code session offers, run by
	// "@agent-<name>" in a prompt.
	Subagents []SessionSubagent `json:"subagents,omitempty"`
	// ReadOnly says the session was started to read only.
	ReadOnly bool `json:"readOnly,omitempty"`
}

// SessionCommand is a slash command a session's agent offers.
type SessionCommand struct {
	Name         string `json:"name"`
	Description  string `json:"description"`
	ArgumentHint string `json:"argumentHint,omitempty"`
	// Builtin says the agent itself provides it, not a user, project or plugin.
	Builtin bool `json:"builtin,omitempty"`
}

// SessionSubagent is a subagent a session's agent offers.
type SessionSubagent struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

type CompactionResult struct {
	Summary          string `json:"summary"`
	FirstKeptEntryID string `json:"firstKeptEntryId"`
	TokensBefore     int    `json:"tokensBefore"`
}

type Usage struct {
	Input       int      `json:"input"`
	Output      int      `json:"output"`
	CacheRead   int      `json:"cacheRead"`
	CacheWrite  int      `json:"cacheWrite"`
	TotalTokens int      `json:"totalTokens"`
	CostUSD     *float64 `json:"costUsd,omitempty"`
}

type SessionStats struct {
	Messages          int   `json:"messages"`
	UserMessages      int   `json:"userMessages"`
	AssistantMessages int   `json:"assistantMessages"`
	ToolCalls         int   `json:"toolCalls"`
	Tokens            Usage `json:"tokens"`
	ContextWindowUsed *int  `json:"contextWindowUsed,omitempty"`
}

// ---- commands ----

type AgentSessionCapabilities struct {
	Protocol    int `json:"protocol"`
	MinProtocol int `json:"minProtocol"`
}

type AgentSessionStartParams struct {
	Protocol      int       `json:"protocol"`
	SessionID     string    `json:"sessionId"`
	TabID         string    `json:"tabId"`
	PaneID        string    `json:"paneId,omitempty"`
	WorkspaceID   string    `json:"workspaceId"`
	CWD           string    `json:"cwd"`
	Model         *ModelRef `json:"model,omitempty"`
	ThinkingLevel string    `json:"thinkingLevel,omitempty"`
	// Agent is "ys" (default) or "claude". A Claude session id is Claude
	// Code's own: a known one resumes.
	Agent string `json:"agent,omitempty"`
	// ReadOnly gives the agent only tools that read and search: it can change
	// no file. A client starts the session with it again after a restart.
	ReadOnly bool `json:"readOnly,omitempty"`
}

type AgentSessionAttachParams struct {
	Protocol    int     `json:"protocol"`
	SessionID   string  `json:"sessionId"`
	TabID       string  `json:"tabId,omitempty"`
	WorkspaceID string  `json:"workspaceId,omitempty"`
	AfterSeq    *uint64 `json:"afterSeq,omitempty"`
}

// AgentSessionAttachResult carries the events after AfterSeq. An incomplete
// replay is empty: the daemon no longer holds every event, and the client
// resyncs with getMessages. An empty list alone cannot say so, because a nil
// list is also [] on the wire.
type AgentSessionAttachResult struct {
	Snapshot         SessionSnapshot        `json:"snapshot"`
	Replay           []SessionEventEnvelope `json:"replay"`
	IsReplayComplete bool                   `json:"isReplayComplete"`
}

// AgentSessionOpenScheduledParams opens a scheduled job run's session in cwd
// to be read: attached while the run goes on, from its transcript after.
type AgentSessionOpenScheduledParams struct {
	Protocol    int    `json:"protocol"`
	SessionID   string `json:"sessionId"`
	TabID       string `json:"tabId,omitempty"`
	WorkspaceID string `json:"workspaceId"`
	CWD         string `json:"cwd"`
}

// AgentSessionRef is the params of commands that only name a session.
type AgentSessionRef struct {
	SessionID string `json:"sessionId"`
}

type AgentSessionStopResult struct {
	Forced bool `json:"forced"`
}

type AgentSessionPromptParams struct {
	SessionID string        `json:"sessionId"`
	Text      string        `json:"text"`
	Images    []PromptImage `json:"images,omitempty"`
	// Delivery is "auto" (default), "steer" or "followUp".
	Delivery string `json:"delivery,omitempty"`
}

type AgentSessionPromptResult struct {
	// Disposition is "started", "queued" or "handled".
	Disposition string `json:"disposition"`
}

type AgentSessionCompactParams struct {
	SessionID    string `json:"sessionId"`
	Instructions string `json:"instructions,omitempty"`
}

type AgentSessionGetMessagesParams struct {
	SessionID     string `json:"sessionId"`
	BeforeEntryID string `json:"beforeEntryId,omitempty"`
	Limit         int    `json:"limit,omitempty"`
}

// AgentSessionGetMessagesResult is a page of messages. The first page (no
// BeforeEntryID) also lists the session's subagent runs, and a Claude Code
// session's background commands.
type AgentSessionGetMessagesResult struct {
	Messages           []SessionMessage    `json:"messages"`
	HasMore            bool                `json:"hasMore"`
	Subagents          []SubagentRun       `json:"subagents,omitempty"`
	BackgroundCommands []BackgroundCommand `json:"backgroundCommands,omitempty"`
}

// AgentSessionStopBackgroundCommandParams names a background command of a session.
type AgentSessionStopBackgroundCommandParams struct {
	SessionID string `json:"sessionId"`
	TaskID    string `json:"taskId"`
}

// BackgroundCommand is a shell command the agent runs in the background,
// such as a Claude Code Bash call with run_in_background. ToolCallID is the
// call that started it. Status is "running", "completed", "failed" or
// "stopped"; Summary is the agent's line about the end, such as the exit code.
type BackgroundCommand struct {
	TaskID      string `json:"taskId"`
	ToolCallID  string `json:"toolCallId"`
	Description string `json:"description,omitempty"`
	Status      string `json:"status"`
	Summary     string `json:"summary,omitempty"`
}

type AgentSessionSetModelParams struct {
	SessionID string   `json:"sessionId"`
	Model     ModelRef `json:"model"`
}

type AgentSessionSetModelResult struct {
	Model ModelInfo `json:"model"`
}

type AgentSessionSetThinkingLevelParams struct {
	SessionID string `json:"sessionId"`
	Level     string `json:"level"`
}

type AgentSessionThinkingLevelResult struct {
	Level string `json:"level"`
}

type AgentSessionSetPermissionModeParams struct {
	SessionID string `json:"sessionId"`
	// Mode is "default", "acceptEdits", "plan" or "auto".
	Mode string `json:"mode"`
}

type AgentSessionPermissionModeResult struct {
	Mode string `json:"mode"`
}

type AgentSessionRespondUIParams struct {
	SessionID string `json:"sessionId"`
	RequestID string `json:"requestId"`
	// Answer answers the request's Question; cancelled, it dismisses the whole request.
	Answer UIAnswer `json:"answer"`
	// MoreAnswers answers the request's More, in order.
	MoreAnswers []UIAnswer `json:"moreAnswers,omitempty"`
}

type AgentSessionRenameParams struct {
	SessionID string `json:"sessionId"`
	Title     string `json:"title"`
}

type AgentSessionListSessionsParams struct {
	CWD string `json:"cwd"`
	// Agent is "ys" (default) or "claude".
	Agent string `json:"agent,omitempty"`
}

type AgentSessionSummary struct {
	SessionID   string `json:"sessionId"`
	Timestamp   int64  `json:"timestamp"`
	Name        string `json:"name,omitempty"`
	PreviewText string `json:"previewText,omitempty"`
	Model       string `json:"model,omitempty"`
	CWD         string `json:"cwd"`
	Agent       string `json:"agent"`
}

type AgentSessionListSessionsResult struct {
	Sessions []AgentSessionSummary `json:"sessions"`
}

// AgentSessionActive is an open session; a subagent's names its parent, its
// run and its role.
type AgentSessionActive struct {
	SessionID       string `json:"sessionId"`
	Agent           string `json:"agent"`
	TabID           string `json:"tabId"`
	WorkspaceID     string `json:"workspaceId"`
	CWD             string `json:"cwd"`
	ParentSessionID string `json:"parentSessionId,omitempty"`
	RunID           string `json:"runId,omitempty"`
	Role            string `json:"role,omitempty"`
	// Name is the session's name; empty until it has one.
	Name string `json:"name,omitempty"`
	// Status is where the session's run is: "idle", "running", or "waiting"
	// for the user to answer a question.
	Status ActiveSessionStatus `json:"status"`
	// Scheduled marks a scheduled job run's session: it is shown from the
	// run, never restored as a chat.
	Scheduled bool `json:"scheduled,omitempty"`
	// ReadOnly says the session was started to read only.
	ReadOnly bool `json:"readOnly,omitempty"`
}

// ActiveSessionStatus is where an open session's run is.
type ActiveSessionStatus string

const (
	ActiveSessionIdle    ActiveSessionStatus = "idle"
	ActiveSessionRunning ActiveSessionStatus = "running"
	// ActiveSessionWaiting: a question waits for the user's answer.
	ActiveSessionWaiting ActiveSessionStatus = "waiting"
)

// activeStatusOf reads a session's run status from its snapshot: a pending
// question outranks the run it pauses.
func activeStatusOf(snapshot SessionSnapshot) ActiveSessionStatus {
	switch {
	case snapshot.PendingUIRequest != nil:
		return ActiveSessionWaiting
	case snapshot.IsStreaming:
		return ActiveSessionRunning
	default:
		return ActiveSessionIdle
	}
}

type AgentSessionListActiveResult struct {
	Sessions []AgentSessionActive `json:"sessions"`
}

type AgentSessionListModelsResult struct {
	Models []ModelInfo `json:"models"`
}

type AgentProviderInfo struct {
	Provider   string `json:"provider"`
	Configured bool   `json:"configured"`
	// Type is "api_key" or "oauth" when configured.
	Type string `json:"type,omitempty"`
	// OAuth says agentSession.login can sign in to the provider; Subscription
	// says that sign-in is a paid subscription.
	OAuth        bool `json:"oauth,omitempty"`
	Subscription bool `json:"subscription,omitempty"`
	// Custom says the provider is a custom endpoint, whose key is managed
	// with agentSession.saveEndpoint.
	Custom bool `json:"custom,omitempty"`
}

type AgentSessionListProvidersResult struct {
	Providers []AgentProviderInfo `json:"providers"`
}

type AgentSessionSaveAPIKeyParams struct {
	Provider string            `json:"provider"`
	Key      string            `json:"key"`
	Env      map[string]string `json:"env,omitempty"`
}

type AgentSessionRemoveProviderParams struct {
	Provider string `json:"provider"`
}

// AgentSessionEmptyResult is the {} result of commands with nothing to return.
type AgentSessionEmptyResult struct{}

// ---- user interaction ----

type UIQuestionOption struct {
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
}

type UIQuestion struct {
	// Kind is "choice", "text" or "confirm".
	Kind          string             `json:"kind"`
	Text          string             `json:"text"`
	Context       string             `json:"context,omitempty"`
	Options       []UIQuestionOption `json:"options,omitempty"`
	AllowMultiple bool               `json:"allowMultiple,omitempty"`
	AllowFreeform bool               `json:"allowFreeform,omitempty"`
	Placeholder   string             `json:"placeholder,omitempty"`
}

// UIRequestOrigin names the child session a question comes from.
type UIRequestOrigin struct {
	ChildSessionID string `json:"childSessionId"`
	RunID          string `json:"runId"`
	Role           string `json:"role"`
}

// UIRequest is what the user is asked at once and answers with one response.
type UIRequest struct {
	RequestID string     `json:"requestId"`
	Question  UIQuestion `json:"question"`
	// More holds the questions after the first when several are asked together.
	More      []UIQuestion     `json:"more,omitempty"`
	TimeoutMs int64            `json:"timeoutMs,omitempty"`
	Origin    *UIRequestOrigin `json:"origin,omitempty"`
}

type UIAnswer struct {
	Selections []string `json:"selections,omitempty"`
	Text       string   `json:"text,omitempty"`
	Confirmed  bool     `json:"confirmed,omitempty"`
	Cancelled  bool     `json:"cancelled,omitempty"`
}
