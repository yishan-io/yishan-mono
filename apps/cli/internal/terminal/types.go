package terminal

type StartRequest struct {
	WorkspaceID string   `json:"workspaceId"`
	ProjectID   string   `json:"projectId,omitempty"`
	Command     string   `json:"command"`
	Args        []string `json:"args,omitempty"`
	Env         []string `json:"env,omitempty"`
	TabID       string   `json:"tabId,omitempty"`
	PaneID      string   `json:"paneId,omitempty"`
	Title       string   `json:"title,omitempty"`
	AgentKind   string   `json:"agentKind,omitempty"`
}

type StartResponse struct {
	SessionID string `json:"sessionId"`
}

type SendRequest struct {
	SessionID string `json:"sessionId"`
	Input     string `json:"input"`
}

type SendResponse struct {
	Written int `json:"written"`
}

type StopRequest struct {
	SessionID string `json:"sessionId"`
}

type StopResponse struct {
	Stopped bool `json:"stopped"`
}

type KillProcessRequest struct {
	PID int `json:"pid"`
}

type KillProcessResponse struct {
	Killed bool `json:"killed"`
}

type ListSessionsRequest struct {
	IncludeExited bool `json:"includeExited,omitempty"`
}

type SessionSummary struct {
	SessionID   string `json:"sessionId"`
	WorkspaceID string `json:"workspaceId"`
	// TabID is the renderer's identity for the session; empty for sessions
	// started elsewhere (for example the CLI).
	TabID     string `json:"tabId,omitempty"`
	PaneID    string `json:"paneId,omitempty"`
	Title     string `json:"title,omitempty"`
	AgentKind string `json:"agentKind,omitempty"`
	// AgentStatus is where the session's agent is in its turn ("idle",
	// "working" or "waiting" for the user); empty without an agent.
	AgentStatus string `json:"agentStatus,omitempty"`
	PID         int    `json:"pid"`
	Status      string `json:"status"`
	StartedAt   string `json:"startedAt,omitempty"`
	ExitedAt    string `json:"exitedAt,omitempty"`
}

type DetectedPort struct {
	SessionID   string `json:"sessionId"`
	WorkspaceID string `json:"workspaceId"`
	PID         int    `json:"pid"`
	Port        int    `json:"port"`
	Address     string `json:"address"`
	ProcessName string `json:"processName"`
}

type SetActiveWorkspaceRequest struct {
	WorkspaceID string `json:"workspaceId,omitempty"`
}

type setActiveWorkspaceResponse struct {
	Updated bool `json:"updated"`
}

type ResizeRequest struct {
	SessionID string `json:"sessionId"`
	Cols      uint16 `json:"cols"`
	Rows      uint16 `json:"rows"`
}

type ResizeResponse struct {
	Resized bool `json:"resized"`
}

type SubscribeRequest struct {
	SessionID string `json:"sessionId"`
}

type SubscribeResponse struct {
	// History is the output before the stream: the stream continues right after it.
	History []byte `json:"history"`
	Running bool   `json:"running"`
}

type UnsubscribeRequest struct {
	SessionID      string `json:"sessionId"`
	SubscriptionID uint64 `json:"subscriptionId"`
}

type UnsubscribeResponse struct {
	Unsubscribed bool `json:"unsubscribed"`
}

type Event struct {
	SessionID string `json:"sessionId"`
	Type      string `json:"type"`
	ExitCode  *int   `json:"exitCode,omitempty"`
	// RawChunk carries the PTY bytes, delivered as a binary WebSocket frame.
	RawChunk []byte `json:"-"`
}

type subscription struct {
	ID         uint64
	History    []byte
	Running    bool
	Subscriber *subscriber
}

type SessionLifecycleEvent struct {
	Action      string `json:"action"`
	SessionID   string `json:"sessionId"`
	WorkspaceID string `json:"workspaceId"`
	TabID       string `json:"tabId,omitempty"`
	PaneID      string `json:"paneId,omitempty"`
	Title       string `json:"title,omitempty"`
	AgentKind   string `json:"agentKind,omitempty"`
	PID         int    `json:"pid"`
	Status      string `json:"status"`
	StartedAt   string `json:"startedAt,omitempty"`
}

type sessionLifecycleListener func(SessionLifecycleEvent)
