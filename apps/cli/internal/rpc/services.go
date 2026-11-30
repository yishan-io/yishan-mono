package rpc

import (
	"context"
	"encoding/json"
)

// The Services interfaces are the application-facing contract the rpc
// namespace handlers call. Each RPC method maps to exactly one typed service
// method. The daemon implements them; handlers never construct services.

// MemoryService backs the memory.* RPC methods. Each method is named after
// the wire method tail; the service type already carries the namespace.
type MemoryService interface {
	Search(ctx context.Context, req MemorySearchParams) (any, error)
	Reconcile(ctx context.Context) (any, error)
	Status(ctx context.Context) (any, error)
	Config(ctx context.Context) (any, error)
	SetConfig(ctx context.Context, req MemoryUpdateConfigParams) (any, error)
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
