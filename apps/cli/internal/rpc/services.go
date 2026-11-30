package rpc

import (
	"context"
	"encoding/json"

	"yishan/apps/cli/internal/terminal"
)

// The Services interfaces are the application-facing contract the rpc
// namespace handlers call. Each RPC method maps to exactly one typed service
// method. The daemon implements them; handlers never construct services.

// TerminalService backs the terminal.* RPC methods. Connection-bound
// subscriptions are wired by the handler (the connection is passed in). Each
// method is named after the wire method tail; the service type already
// carries the namespace.
type TerminalService interface {
	Start(ctx context.Context, connection *Connection, req terminal.StartRequest) (any, error)
	Send(ctx context.Context, req terminal.SendRequest) (any, error)
	Read(ctx context.Context, req terminal.ReadRequest) (any, error)
	Stop(ctx context.Context, req terminal.StopRequest) (any, error)
	KillProcess(ctx context.Context, req terminal.KillProcessRequest) (any, error)
	ListSessions(ctx context.Context, req terminal.ListSessionsRequest) (any, error)
	ListPorts(ctx context.Context) (any, error)
	Resize(ctx context.Context, req terminal.ResizeRequest) (any, error)
	Subscribe(ctx context.Context, connection *Connection, req terminal.SubscribeRequest) (any, error)
	Unsubscribe(ctx context.Context, connection *Connection, req terminal.UnsubscribeRequest) (any, error)
}

// MemoryService backs the memory.* RPC methods. Each method is named after
// the wire method tail; the service type already carries the namespace.
type MemoryService interface {
	Search(ctx context.Context, req MemorySearchParams) (any, error)
	Reconcile(ctx context.Context) (any, error)
	Status(ctx context.Context) (any, error)
	Config(ctx context.Context) (any, error)
	SetConfig(ctx context.Context, req MemoryUpdateConfigParams) (any, error)
}

// LocalTaskService backs the localTask.* RPC methods.
type LocalTaskService interface {
	Create(ctx context.Context, req LocalTaskCreateParams) (any, error)
	Get(ctx context.Context, req LocalTaskIDParams) (any, error)
	GetDetails(ctx context.Context, req LocalTaskIDParams) (any, error)
	GetContextDetails(ctx context.Context, req LocalTaskIDParams) (any, error)
	GetTaskTemplates(ctx context.Context, req struct{}) (any, error)
	SetTaskTemplates(ctx context.Context, req LocalTaskSetTemplatesParams) (any, error)
	List(ctx context.Context, req LocalTaskListParams) (any, error)
	ListProjection(ctx context.Context, req LocalTaskListProjectionParams) (any, error)
	ListTags(ctx context.Context) (any, error)
	ListTagCatalog(ctx context.Context) (any, error)
	UpdateTagColor(ctx context.Context, req LocalTaskUpdateTagColorParams) (any, error)
	CreateTag(ctx context.Context, req LocalTaskCreateTagParams) (any, error)
	RenameTag(ctx context.Context, req LocalTaskRenameTagParams) (any, error)
	DeleteTag(ctx context.Context, req LocalTaskDeleteTagParams) (any, error)
	Update(ctx context.Context, req LocalTaskUpdateParams) (any, error)
	Search(ctx context.Context, req LocalTaskSearchParams) (any, error)
	LinkWorkspace(ctx context.Context, req LocalTaskLinkWorkspaceParams) (any, error)
	UnlinkWorkspace(ctx context.Context, req LocalTaskLinkIDParams) (any, error)
	UpdateWorkspaceLinkStatus(ctx context.Context, req LocalTaskUpdateLinkStatusParams) (any, error)
	ListWorkspaceLinks(ctx context.Context, req LocalTaskWorkspaceIDParams) (any, error)
	ListTaskLinks(ctx context.Context, req LocalTaskIDParams) (any, error)
	ReadDocument(ctx context.Context, req LocalTaskReadDocumentParams) (any, error)
	WriteDocument(ctx context.Context, req LocalTaskWriteDocumentParams) (any, error)
	AppendNote(ctx context.Context, req LocalTaskAppendNoteParams) (any, error)
	Finish(ctx context.Context, req LocalTaskFinishParams) (any, error)
}

// SystemService backs the daemon./app./agent./tokenUsage./node. RPC methods.
// Each method is named after the wire method tail; the service type already
// carries the namespace.
type SystemService interface {
	DaemonPing() (any, error)
	FrontendEventsStream(ctx context.Context, connection *Connection) (any, error)
	AgentListDetectionStatuses(ctx context.Context, params json.RawMessage) (any, error)
	CLIToolListStatuses(ctx context.Context, params json.RawMessage) (any, error)
	CLIToolInstall(ctx context.Context, req SystemCLIToolInstallParams) (any, error)
	CLIToolUninstall(ctx context.Context, req SystemCLIToolUninstallParams) (any, error)
	IntegrationGitHubStatus(ctx context.Context, params json.RawMessage) (any, error)
	AppPersistAuthTokens(ctx context.Context, params json.RawMessage) (any, error)
	AppGetAccessToken(ctx context.Context) (any, error)
	AppCheckAuthStatus(ctx context.Context) (any, error)
	AppLogout(ctx context.Context) (any, error)
	AppReloadAuthConfig(ctx context.Context) (any, error)
	AgentListModels(ctx context.Context, req SystemAgentListModelsParams) (any, error)
	TokenUsageDebugState(ctx context.Context) (any, error)
}
